import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { RoomRegistry } from '../src/rooms/RoomRegistry.js';
import { setupSignalingServer, registry } from '../src/signalingServer.js';
import { authService } from '../src/auth/AuthService.js';

async function createTestServer(opts?: { hostGraceMs?: number; heartbeatIntervalMs?: number }) {
  const httpServer = http.createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const wss = new WebSocketServer({ server: httpServer });
  const handle = setupSignalingServer(wss, opts);
  return {
    wss,
    url: `ws://127.0.0.1:${port}`,
    handle,
    close: async () => {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  };
}

async function connectWs(url: string) {
  const ws = new WebSocket(url);
  const messages: any[] = [];
  const waiters: Array<{ pred: (m: any) => boolean; resolve: (m: any) => void }> = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    messages.push(msg);
    const idx = waiters.findIndex((w) => w.pred(msg));
    if (idx !== -1) {
      const [w] = waiters.splice(idx, 1);
      w!.resolve(msg);
    }
  });

  const waitFor = (pred: (m: any) => boolean, timeoutMs = 2000) => {
    const existing = messages.find(pred);
    if (existing) {
      return Promise.resolve(existing);
    }
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.resolve === wrapped);
        if (idx !== -1) waiters.splice(idx, 1);
        reject(new Error(`Timeout waiting for message (${timeoutMs}ms)`));
      }, timeoutMs);
      const wrapped = (m: any) => {
        clearTimeout(timer);
        resolve(m);
      };
      waiters.push({ pred, resolve: wrapped });
    });
  };

  const welcome = await waitFor((m) => m.type === 'WELCOME');
  await waitFor((m) => m.type === 'room_list');
  return { ws, peerId: welcome.peerId as string, messages, waitFor };
}

describe('WebSocket Session Identity Verification & Room Reclaim Security', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('blocks unauthenticated SET_USER_ID, AUTH_SESSION, and IDENTIFY from evicting a verified session', async () => {
    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'valid-token-canary-evict') {
        return {
          id: 'canary-user-evict',
          username: 'CanaryVictim',
          displayName: 'CanaryVictim',
          email: 'victim@example.com',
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
      return null;
    });

    const srv = await createTestServer({ heartbeatIntervalMs: 5000 });
    cleanups.push(() => srv.close());

    const victimA = await connectWs(srv.url);
    const attackerB = await connectWs(srv.url);
    cleanups.push(
      () => victimA.ws.close(),
      () => attackerB.ws.close()
    );

    let victimClosed = false;
    victimA.ws.on('close', () => {
      victimClosed = true;
    });

    // Victim authenticates with a valid server-verified token
    victimA.ws.send(
      JSON.stringify({
        type: 'AUTH_SESSION',
        accessToken: 'valid-token-canary-evict',
        singleSession: true
      })
    );
    await new Promise((r) => setTimeout(r, 50));

    // Attacker attempts multiple unauthenticated eviction vectors
    attackerB.ws.send(
      JSON.stringify({
        type: 'SET_USER_ID',
        userId: 'canary-user-evict',
        singleSession: true
      })
    );
    attackerB.ws.send(
      JSON.stringify({
        type: 'AUTH_SESSION',
        userId: 'canary-user-evict',
        accessToken: 'forged-invalid-access-token-long-enough',
        singleSession: true
      })
    );
    attackerB.ws.send(
      JSON.stringify({
        type: 'IDENTIFY',
        userId: 'canary-user-evict',
        singleSession: true,
        accessToken: 'forged-invalid-access-token-long-enough'
      })
    );
    await new Promise((r) => setTimeout(r, 100));

    expect(victimClosed).toBe(false);
    expect(victimA.ws.readyState).toBe(WebSocket.OPEN);
    expect(victimA.messages.some((m) => m.type === 'SESSION_REPLACED')).toBe(false);

    // Legitimate second session with valid token DOES evict victimA
    const legitimateTab2 = await connectWs(srv.url);
    cleanups.push(() => legitimateTab2.ws.close());
    legitimateTab2.ws.send(
      JSON.stringify({
        type: 'AUTH_SESSION',
        accessToken: 'valid-token-canary-evict',
        singleSession: true
      })
    );

    const replaced = await victimA.waitFor((m) => m.type === 'SESSION_REPLACED');
    expect(replaced.code).toBe('SESSION_REPLACED');
  });

  it('blocks unauthenticated IDENTIFY + RECLAIM_ROOM takeover against active and grace-window rooms while allowing verified host reclaim', async () => {
    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'valid-token-canary-host') {
        return {
          id: 'canary-user-host',
          username: 'CanaryHost',
          displayName: 'CanaryHost',
          email: 'host@example.com',
          role: 'representante',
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
      return null;
    });

    const srv = await createTestServer({ hostGraceMs: 1000, heartbeatIntervalMs: 5000 });
    cleanups.push(() => srv.close());

    const hostA = await connectWs(srv.url);
    const attackerC = await connectWs(srv.url);
    cleanups.push(() => attackerC.ws.close());

    hostA.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Host Protected Room',
        stadiumId: 'mediano',
        maxPlayers: 6,
        accessToken: 'valid-token-canary-host',
        clientSessionId: 'host-session-1'
      })
    );
    const created = await hostA.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;
    expect(registry.getRoomById(roomId)?.hostUserId).toBe('canary-user-host');

    // Attack 1: Unauthenticated clientC spoofs IDENTIFY userId and sends RECLAIM_ROOM while host is active
    attackerC.ws.send(JSON.stringify({ type: 'IDENTIFY', userId: 'canary-user-host' }));
    attackerC.ws.send(JSON.stringify({ type: 'RECLAIM_ROOM', roomId }));
    const err1 = await attackerC.waitFor(
      (m) => m.type === 'ERROR' && m.code === 'UNAUTHORIZED_RECLAIM'
    );
    expect(err1.code).toBe('UNAUTHORIZED_RECLAIM');
    expect(registry.getRoomById(roomId)?.hostPeerId).toBe(hostA.peerId);

    // Attack 2: Even with matching clientSessionId while host is STILL connected (hostDisconnectedAt == null), reclaim is rejected
    const attackerD = await connectWs(srv.url);
    cleanups.push(() => attackerD.ws.close());
    attackerD.ws.send(
      JSON.stringify({
        type: 'RECLAIM_ROOM',
        roomId,
        clientSessionId: 'host-session-1'
      })
    );
    const err2 = await attackerD.waitFor(
      (m) => m.type === 'ERROR' && m.code === 'UNAUTHORIZED_RECLAIM'
    );
    expect(err2.code).toBe('UNAUTHORIZED_RECLAIM');
    expect(registry.getRoomById(roomId)?.hostPeerId).toBe(hostA.peerId);

    // Host drops unexpectedly -> enters grace window
    hostA.ws.terminate();
    await new Promise((r) => setTimeout(r, 60));

    // Attack 3: During grace window, unauthenticated forged userId still fails with UNAUTHORIZED_RECLAIM
    const attackerE = await connectWs(srv.url);
    cleanups.push(() => attackerE.ws.close());
    attackerE.ws.send(JSON.stringify({ type: 'IDENTIFY', userId: 'canary-user-host' }));
    attackerE.ws.send(JSON.stringify({ type: 'RECLAIM_ROOM', roomId }));
    const err3 = await attackerE.waitFor(
      (m) => m.type === 'ERROR' && m.code === 'UNAUTHORIZED_RECLAIM'
    );
    expect(err3.code).toBe('UNAUTHORIZED_RECLAIM');

    // Legitimate authenticated host reconnects with valid accessToken and reclaims the room
    const hostA2 = await connectWs(srv.url);
    cleanups.push(() => hostA2.ws.close());
    hostA2.ws.send(
      JSON.stringify({
        type: 'RECLAIM_ROOM',
        roomId,
        accessToken: 'valid-token-canary-host'
      })
    );
    const reclaimed = await hostA2.waitFor((m) => m.type === 'ROOM_RECLAIMED');
    expect(reclaimed.roomId).toBe(roomId);
    expect(reclaimed.hostPeerId).toBe(hostA2.peerId);
    expect(registry.getRoomById(roomId)?.hostPeerId).toBe(hostA2.peerId);
  });

  it('restricts RoomRegistry.reclaimRoom when hostDisconnectedAt == null unless reclaimToken or verified hostUserId reconnect', () => {
    const localRegistry = new RoomRegistry();
    const room = localRegistry.createRoom('host-peer-1', {
      name: 'Active Room',
      stadiumId: 'mediano',
      maxPlayers: 6,
      hostUserId: 'verified-host-1',
      hostClientSessionId: 'sess-1'
    });

    // Different peer with only matching clientSessionId while host is still connected -> rejected
    const stealBySession = localRegistry.reclaimRoom(room.id, 'other-peer', {
      hostClientSessionId: 'sess-1'
    });
    expect(stealBySession.ok).toBe(false);
    if (!stealBySession.ok) expect(stealBySession.code).toBe('UNAUTHORIZED_RECLAIM');

    // Different peer with matching hostUserId but without previousHostPeerId while host is connected -> rejected
    const stealWithoutPrevPeer = localRegistry.reclaimRoom(room.id, 'other-peer', {
      hostUserId: 'verified-host-1'
    });
    expect(stealWithoutPrevPeer.ok).toBe(false);
    if (!stealWithoutPrevPeer.ok) expect(stealWithoutPrevPeer.code).toBe('UNAUTHORIZED_RECLAIM');

    // Same active host -> allowed
    const sameHost = localRegistry.reclaimRoom(room.id, 'host-peer-1', {});
    expect(sameHost.ok).toBe(true);

    // Valid reconnect with secret reclaimToken while host is connected -> allowed
    const byToken = localRegistry.reclaimRoom(room.id, 'host-peer-2', {
      reclaimToken: room.reclaimToken
    });
    expect(byToken.ok).toBe(true);
    expect(room.hostPeerId).toBe('host-peer-2');

    // Valid reconnect with verified hostUserId + matching previousHostPeerId -> allowed
    const byVerifiedReconnect = localRegistry.reclaimRoom(room.id, 'host-peer-3', {
      hostUserId: 'verified-host-1',
      previousHostPeerId: 'host-peer-2'
    });
    expect(byVerifiedReconnect.ok).toBe(true);
    expect(room.hostPeerId).toBe('host-peer-3');
  });
});
