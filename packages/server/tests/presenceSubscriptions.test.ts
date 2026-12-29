import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { authService, type UserProfileRecord } from '../src/auth/AuthService.js';
import { setupSignalingServer } from '../src/signalingServer.js';

async function startTestServer() {
  const httpServer = createServer();
  await new Promise<void>((resolveListen) =>
    httpServer.listen(0, '127.0.0.1', () => resolveListen())
  );
  const port = (httpServer.address() as any).port as number;
  const wss = new WebSocketServer({ server: httpServer });
  const ctx = setupSignalingServer(wss);

  return {
    port,
    wss,
    ctx,
    close: async () => {
      for (const c of wss.clients) {
        try {
          c.terminate();
        } catch {}
      }
      await new Promise<void>((resolveWss) => wss.close(() => resolveWss()));
      if (httpServer.listening) {
        await new Promise<void>((resolveHttp) => httpServer.close(() => resolveHttp()));
      }
    }
  };
}

async function connectClient(port: number): Promise<{ ws: WebSocket; messages: any[] }> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const messages: any[] = [];
  await new Promise<void>((resolveOpen, reject) => {
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString());
      messages.push(parsed);
      if (parsed.type === 'WELCOME') resolveOpen();
    });
  });
  return { ws, messages };
}

function makeProfile(id: string, username: string): UserProfileRecord {
  return {
    id,
    username,
    displayName: username,
    email: `${id}@example.com`,
    role: 'jugador',
    isVerified: true,
    nameChanged: false,
    elo: 1000,
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    mvpCount: 0
  };
}

describe('Server Interest-Set Presence Subscriptions & O(K) Fan-Out', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function mockTokenAuth() {
    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (!token || !token.startsWith('tok:')) return null;
      const id = token.slice(4);
      return makeProfile(id, `User_${id}`);
    });
    vi.spyOn(authService, 'fetchSocialState').mockResolvedValue({
      success: true,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      blockedUsers: []
    });
  }

  it('sends exactly K PRESENCE_DELTA and PRESENCE_OFFLINE frames to K subscribers out of N connected sockets', async () => {
    mockTokenAuth();
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const N = 16;
    const K = 4;

    const subject = await connectClient(srv.port);
    cleanups.push(() => subject.ws.terminate());

    const watchers = await Promise.all(Array.from({ length: N }, () => connectClient(srv.port)));
    cleanups.push(() => {
      for (const w of watchers) {
        try {
          w.ws.terminate();
        } catch {}
      }
    });

    // First K watchers subscribe to user-A; remaining N-K subscribe to other users or empty list
    for (let i = 0; i < N; i++) {
      const userIds = i < K ? ['user-A'] : i % 2 === 0 ? ['user-other'] : [];
      watchers[i]!.ws.send(
        JSON.stringify({
          type: 'PRESENCE_REQ',
          accessToken: `tok:watcher-${i}`,
          userIds
        })
      );
    }

    await vi.waitFor(() => {
      expect(watchers.every((w) => w.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT'))).toBe(
        true
      );
    });

    // Subject A emits PRESENCE_UPDATE
    subject.ws.send(
      JSON.stringify({
        type: 'PRESENCE_UPDATE',
        accessToken: 'tok:user-A',
        status: 'in_room',
        roomId: 'room-77',
        roomName: 'Arena 3v3',
        isLocked: false,
        isFull: false
      })
    );

    await vi.waitFor(() => {
      const received = watchers
        .slice(0, K)
        .filter((w) =>
          w.messages.some((m) => m.type === 'PRESENCE_DELTA' && m.presence?.userId === 'user-A')
        );
      expect(received).toHaveLength(K);
    });
    await new Promise((r) => setTimeout(r, 60));

    const totalDeltaFrames = watchers.reduce(
      (sum, w) => sum + w.messages.filter((m) => m.type === 'PRESENCE_DELTA').length,
      0
    );
    expect(totalDeltaFrames).toBe(K);
    for (let i = K; i < N; i++) {
      expect(watchers[i]!.messages.filter((m) => m.type === 'PRESENCE_DELTA')).toHaveLength(0);
    }

    // Subject A disconnects -> exactly K PRESENCE_OFFLINE frames sent
    subject.ws.close();

    await vi.waitFor(() => {
      const offlineCount = watchers
        .slice(0, K)
        .filter((w) =>
          w.messages.some((m) => m.type === 'PRESENCE_OFFLINE' && m.userId === 'user-A')
        ).length;
      expect(offlineCount).toBe(K);
    });
    await new Promise((r) => setTimeout(r, 60));

    const totalOfflineFrames = watchers.reduce(
      (sum, w) => sum + w.messages.filter((m) => m.type === 'PRESENCE_OFFLINE').length,
      0
    );
    expect(totalOfflineFrames).toBe(K);
    for (let i = K; i < N; i++) {
      expect(watchers[i]!.messages.filter((m) => m.type === 'PRESENCE_OFFLINE')).toHaveLength(0);
    }
  });

  it('returns only requested online users on PRESENCE_REQ, returns [] when omitted/empty, and caps invalid/excess userIds at 500', async () => {
    mockTokenAuth();
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Seed 4 online users in memory
    srv.ctx.socialService.updatePresence({ userId: 'u1', username: 'U1', status: 'lobby' }, 1000);
    srv.ctx.socialService.updatePresence(
      { userId: 'u2', username: 'U2', status: 'training' },
      1001
    );
    srv.ctx.socialService.updatePresence({ userId: 'u3', username: 'U3', status: 'lobby' }, 1002);
    srv.ctx.socialService.updatePresence({ userId: 'u4', username: 'U4', status: 'lobby' }, 1003);

    const client = await connectClient(srv.port);
    cleanups.push(() => client.ws.terminate());

    // 1. Explicit userIds: ['u1', 'u2'] -> returns only u1 and u2, omits u3 and u4
    client.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:viewer-1',
        userIds: ['u1', 'u2', 'offline-u9', 123, null, '', '  ', 'u1']
      })
    );

    await vi.waitFor(() => {
      expect(client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')).toHaveLength(1);
    });
    const snap1 = client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')[0];
    expect(snap1.presences.map((p: any) => p.userId).sort()).toEqual(['u1', 'u2']);

    // 2. Empty userIds -> returns []
    client.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:viewer-1',
        userIds: []
      })
    );
    await vi.waitFor(() => {
      expect(client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')).toHaveLength(2);
    });
    const snap2 = client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')[1];
    expect(snap2.presences).toEqual([]);

    // 3. Omitted userIds -> returns [] (no accidental full-server dump)
    client.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:viewer-1'
      })
    );
    await vi.waitFor(() => {
      expect(client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')).toHaveLength(3);
    });
    const snap3 = client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')[2];
    expect(snap3.presences).toEqual([]);

    // 4. More than 500 IDs + invalid entries -> capped at 500 unique valid IDs
    const oversized = [
      null,
      42,
      '   ',
      ...Array.from({ length: 650 }, (_, idx) => `bulk-u-${idx}`)
    ];
    client.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:viewer-1',
        userIds: oversized
      })
    );
    await vi.waitFor(() => {
      expect(client.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT')).toHaveLength(4);
    });
    const [serverSocket] = Array.from(srv.ctx.presenceSubsBySocket.keys());
    expect(serverSocket).toBeDefined();
    expect(srv.ctx.presenceSubsBySocket.get(serverSocket!)?.size).toBe(500);
    expect(srv.ctx.presenceSubscribersByUserId.has('bulk-u-0')).toBe(true);
    expect(srv.ctx.presenceSubscribersByUserId.has('bulk-u-499')).toBe(true);
    expect(srv.ctx.presenceSubscribersByUserId.has('bulk-u-500')).toBe(false);
  });

  it('removes all subscription entries and prunes empty reverse-index sets when a subscribed socket closes', async () => {
    mockTokenAuth();
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const sub1 = await connectClient(srv.port);
    const sub2 = await connectClient(srv.port);
    cleanups.push(() => sub1.ws.terminate());
    cleanups.push(() => sub2.ws.terminate());

    sub1.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:sub-1',
        userIds: ['target-shared', 'target-only-1']
      })
    );
    sub2.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'tok:sub-2',
        userIds: ['target-shared']
      })
    );

    await vi.waitFor(() => {
      expect(srv.ctx.presenceSubsBySocket.size).toBe(2);
      expect(srv.ctx.presenceSubscribersByUserId.get('target-shared')?.size).toBe(2);
      expect(srv.ctx.presenceSubscribersByUserId.get('target-only-1')?.size).toBe(1);
    });

    // Close sub1 -> target-only-1 pruned completely, target-shared decremented to 1
    sub1.ws.close();
    await vi.waitFor(() => {
      expect(srv.ctx.presenceSubsBySocket.size).toBe(1);
      expect(srv.ctx.presenceSubscribersByUserId.has('target-only-1')).toBe(false);
      expect(srv.ctx.presenceSubscribersByUserId.get('target-shared')?.size).toBe(1);
    });

    // Close sub2 -> both maps completely empty (zero leaked socket references)
    sub2.ws.close();
    await vi.waitFor(() => {
      expect(srv.ctx.presenceSubsBySocket.size).toBe(0);
      expect(srv.ctx.presenceSubscribersByUserId.size).toBe(0);
    });
  });

  it('regression guard: broadcastPresenceDelta and broadcastPresenceOffline do not iterate wss.clients or activeUserSockets', () => {
    const src = readFileSync(resolve(import.meta.dirname, '../src/signalingServer.ts'), 'utf8');
    const deltaMatch = src.match(/function broadcastPresenceDelta\([\s\S]*?\n {2}\}/);
    const offlineMatch = src.match(/function broadcastPresenceOffline\([\s\S]*?\n {2}\}/);

    expect(deltaMatch).not.toBeNull();
    expect(offlineMatch).not.toBeNull();

    expect(deltaMatch![0]).toContain('presenceSubscribersByUserId.get');
    expect(deltaMatch![0]).not.toContain('wss.clients');
    expect(deltaMatch![0]).not.toContain('activeUserSockets');

    expect(offlineMatch![0]).toContain('presenceSubscribersByUserId.get');
    expect(offlineMatch![0]).not.toContain('wss.clients');
    expect(offlineMatch![0]).not.toContain('activeUserSockets');
  });

  it('before-and-after benchmark: 100 connected sockets, 10 subscribers, 100 PRESENCE_UPDATE events confirms O(K) fan-out', async () => {
    mockTokenAuth();
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const N = 100;
    const K = 10;
    const EVENTS = 100;

    // Baseline model: global wss.clients broadcast sends N frames per PRESENCE_UPDATE
    const baselineFrames = N * EVENTS;

    const subject = await connectClient(srv.port);
    cleanups.push(() => subject.ws.terminate());

    // Connect N watchers in parallel
    const watchers = await Promise.all(Array.from({ length: N }, () => connectClient(srv.port)));
    cleanups.push(() => {
      for (const w of watchers) {
        try {
          w.ws.terminate();
        } catch {}
      }
    });

    for (let i = 0; i < N; i++) {
      watchers[i]!.ws.send(
        JSON.stringify({
          type: 'PRESENCE_REQ',
          accessToken: `tok:bench-w-${i}`,
          userIds: i < K ? ['bench-subject'] : [`unrelated-${i}`]
        })
      );
    }

    await vi.waitFor(() => {
      expect(watchers.every((w) => w.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT'))).toBe(
        true
      );
    });

    // Send 100 PRESENCE_UPDATE events from bench-subject
    const statuses = ['lobby', 'in_room', 'training'] as const;
    for (let e = 0; e < EVENTS; e++) {
      subject.ws.send(
        JSON.stringify({
          type: 'PRESENCE_UPDATE',
          accessToken: 'tok:bench-subject',
          status: statuses[e % statuses.length],
          roomId: e % 3 === 1 ? `room-${e}` : undefined
        })
      );
    }

    await vi.waitFor(
      () => {
        const subscriberTotal = watchers
          .slice(0, K)
          .reduce(
            (sum, w) => sum + w.messages.filter((m) => m.type === 'PRESENCE_DELTA').length,
            0
          );
        expect(subscriberTotal).toBe(K * EVENTS);
      },
      { timeout: 10_000 }
    );
    await new Promise((r) => setTimeout(r, 80));

    const postFixFrames = watchers.reduce(
      (sum, w) => sum + w.messages.filter((m) => m.type === 'PRESENCE_DELTA').length,
      0
    );
    const unrelatedFrames = watchers
      .slice(K)
      .reduce((sum, w) => sum + w.messages.filter((m) => m.type === 'PRESENCE_DELTA').length, 0);

    // 10,000 baseline frames -> 1,000 post-fix frames (10x reduction; strictly O(K * E))
    expect(baselineFrames).toBe(10_000);
    expect(postFixFrames).toBe(K * EVENTS);
    expect(postFixFrames).toBe(1_000);
    expect(unrelatedFrames).toBe(0);
    expect(postFixFrames).toBeLessThan(baselineFrames);
  });
});
