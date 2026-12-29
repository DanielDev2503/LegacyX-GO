import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { setupSignalingServer, registry } from '../src/signalingServer.js';
import { authService } from '../src/auth/AuthService.js';

async function createTestServer(opts?: { hostGraceMs?: number }) {
  const httpServer = http.createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const wss = new WebSocketServer({ server: httpServer });
  const handle = setupSignalingServer(wss, opts);

  return {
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

async function connectClient(url: string) {
  const ws = new WebSocket(url);
  const queue: any[] = [];
  const waiters: Array<{ pred: (m: any) => boolean; resolve: (m: any) => void }> = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const idx = waiters.findIndex((w) => w.pred(msg));
    if (idx !== -1) {
      const [w] = waiters.splice(idx, 1);
      w!.resolve(msg);
    } else {
      queue.push(msg);
    }
  });

  const waitFor = (pred: (m: any) => boolean, timeoutMs = 3000) => {
    const i = queue.findIndex(pred);
    if (i !== -1) {
      const [found] = queue.splice(i, 1);
      return Promise.resolve(found);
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
  return {
    ws,
    peerId: welcome.peerId as string,
    waitFor,
    drain: () => {
      queue.length = 0;
    },
    getQueued: () => [...queue]
  };
}

describe('Immutable Server-Assigned Peer IDs — Anti-Spoofing Security Suite', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('ignores spoofed msg.peerId on UPDATE_ROOM, preserves peerSockets ownership, and survives attacker disconnect', async () => {
    const srv = await createTestServer();
    cleanups.push(() => srv.close());

    const host = await connectClient(srv.url);
    const attacker = await connectClient(srv.url);
    cleanups.push(() => host.ws.close());

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'ORIGINAL_HOST_ROOM',
        stadiumId: 'mediano',
        maxPlayers: 6
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;
    const hostServerSocket = srv.handle.peerSockets.get(host.peerId);
    expect(hostServerSocket).toBeDefined();

    // Attacker joins room and reads leakedHostPeerId from ROOM_JOINED
    attacker.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, nickname: 'Attacker' }));
    const joined = await attacker.waitFor((m) => m.type === 'ROOM_JOINED');
    const leakedHostPeerId = joined.hostPeerId as string;
    expect(leakedHostPeerId).toBe(host.peerId);

    // Attacker attempts to hijack host peerId via UPDATE_ROOM
    attacker.ws.send(
      JSON.stringify({
        type: 'UPDATE_ROOM',
        roomId,
        peerId: leakedHostPeerId,
        name: 'CANARY_HIJACKED_ROOM'
      })
    );

    await new Promise((r) => setTimeout(r, 50));

    // Verify peerSockets was NOT overwritten
    expect(srv.handle.peerSockets.get(host.peerId)).toBe(hostServerSocket);

    // Query GET_ROOMS from host socket and verify room name is unchanged
    host.drain();
    host.ws.send(JSON.stringify({ type: 'GET_ROOMS' }));
    const listMsg = await host.waitFor((m) => m.type === 'room_list');
    const targetRoom = listMsg.rooms.find((r: any) => r.id === roomId);
    expect(targetRoom).toBeDefined();
    expect(targetRoom.name).toBe('ORIGINAL_HOST_ROOM');

    // Disconnect attacker after spoofed frames -> must NOT remove host from peerSockets or destroy host's room
    await new Promise<void>((resolve) => {
      attacker.ws.once('close', () => resolve());
      attacker.ws.close();
    });
    await new Promise((r) => setTimeout(r, 60));

    expect(srv.handle.peerSockets.get(host.peerId)).toBe(hostServerSocket);
    const roomAfterDisconnect = registry.getRoomById(roomId);
    expect(roomAfterDisconnect).toBeDefined();
    expect(roomAfterDisconnect?.name).toBe('ORIGINAL_HOST_ROOM');
    expect(roomAfterDisconnect?.hostDisconnectedAt).toBeNull();
  });

  it('rejects spoofed CLOSE_ROOM and ROOM_MODERATION_ACTION from non-host client using hostPeerId', async () => {
    const srv = await createTestServer();
    cleanups.push(() => srv.close());

    const host = await connectClient(srv.url);
    const attacker = await connectClient(srv.url);
    const victimGuest = await connectClient(srv.url);
    cleanups.push(
      () => host.ws.close(),
      () => attacker.ws.close(),
      () => victimGuest.ws.close()
    );

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Protected Moderation Room',
        stadiumId: 'mediano',
        maxPlayers: 6
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;

    attacker.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, nickname: 'Attacker' }));
    const joined = await attacker.waitFor((m) => m.type === 'ROOM_JOINED');
    const leakedHostPeerId = joined.hostPeerId as string;

    victimGuest.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, nickname: 'VictimGuest' }));
    await victimGuest.waitFor((m) => m.type === 'ROOM_JOINED');
    victimGuest.drain();

    // Attacker tries to ban victimGuest by spoofing hostPeerId
    attacker.ws.send(
      JSON.stringify({
        type: 'ROOM_MODERATION_ACTION',
        peerId: leakedHostPeerId,
        roomId,
        action: 'ban',
        targetPeerId: victimGuest.peerId
      })
    );

    // Attacker tries to close the room by spoofing hostPeerId
    attacker.ws.send(
      JSON.stringify({
        type: 'CLOSE_ROOM',
        peerId: leakedHostPeerId,
        roomId
      })
    );

    await new Promise((r) => setTimeout(r, 80));

    // Room must still exist, victimGuest must still be in room and not banned or kicked
    const room = registry.getRoomById(roomId);
    expect(room).toBeDefined();
    expect(room?.guests.has(victimGuest.peerId)).toBe(true);
    expect(registry.isBannedFromRoom(roomId, victimGuest.peerId)).toBe(false);
    expect(victimGuest.getQueued().some((m) => m.type === 'ROOM_MODERATION_NOTICE')).toBe(false);
    expect(victimGuest.getQueued().some((m) => m.type === 'ROOM_CLOSED_NOTICE')).toBe(false);
  });

  it('rejects spoofed RANKED_MATCH_START, START_MATCH_TOKEN, REPORT_MATCH_PROGRESSION, and RANKED_MATCH_REPORT without reusing hostAccessToken', async () => {
    const srv = await createTestServer();
    cleanups.push(() => srv.close());

    const verifySpy = vi
      .spyOn(authService, 'verifySession')
      .mockImplementation(async (token?: string | null) => {
        if (token === 'secret-host-jwt-token') {
          return {
            id: 'rep-host-uuid',
            username: 'HostRep',
            displayName: 'HostRep',
            email: 'rep@legacyx.gg',
            role: 'representante',
            isVerified: true,
            nameChanged: false
          } as any;
        }
        if (token === 'verified-player-jwt-token') {
          return {
            id: 'player-attacker-uuid',
            username: 'AttackerPlayer',
            displayName: 'AttackerPlayer',
            email: 'attacker@legacyx.gg',
            role: 'jugador',
            isVerified: true,
            nameChanged: false
          } as any;
        }
        return null;
      });

    const host = await connectClient(srv.url);
    const attacker = await connectClient(srv.url);
    cleanups.push(
      () => host.ws.close(),
      () => attacker.ws.close()
    );

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Ranked Integrity Room',
        stadiumId: 'mediano',
        maxPlayers: 6,
        roomType: 'ranked',
        accessToken: 'secret-host-jwt-token'
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;

    attacker.ws.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomId,
        accessToken: 'verified-player-jwt-token'
      })
    );
    const joined = await attacker.waitFor((m) => m.type === 'ROOM_JOINED');
    const leakedHostPeerId = joined.hostPeerId as string;

    verifySpy.mockClear();

    // 1. Spoofed RANKED_MATCH_START without accessToken
    attacker.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_START',
        roomId,
        peerId: leakedHostPeerId,
        participantUserIds: ['rep-host-uuid', 'player-attacker-uuid']
      })
    );
    const startErr = await attacker.waitFor(
      (m) => m.type === 'ERROR' && m.code === 'RANKED_START_DENIED'
    );
    expect(startErr.code).toBe('RANKED_START_DENIED');

    // 2. Spoofed START_MATCH_TOKEN
    attacker.ws.send(
      JSON.stringify({
        type: 'START_MATCH_TOKEN',
        roomId,
        peerId: leakedHostPeerId,
        participantUserIds: ['rep-host-uuid', 'player-attacker-uuid']
      })
    );
    const tokenErr = await attacker.waitFor(
      (m) => m.type === 'ERROR' && m.code === 'MATCH_TOKEN_DENIED'
    );
    expect(tokenErr.code).toBe('MATCH_TOKEN_DENIED');

    // 3. Spoofed REPORT_MATCH_PROGRESSION
    attacker.ws.send(
      JSON.stringify({
        type: 'REPORT_MATCH_PROGRESSION',
        roomId,
        peerId: leakedHostPeerId,
        matchToken: 'fake-token',
        durationSeconds: 180,
        participants: []
      })
    );
    const progErr = await attacker.waitFor((m) => m.type === 'MATCH_PROGRESSION_RESULT');
    expect(progErr.success).toBe(false);

    // 4. Spoofed RANKED_MATCH_REPORT without accessToken -> must NOT call verifySession with hostAccessToken
    attacker.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_REPORT',
        roomId,
        peerId: leakedHostPeerId,
        matchToken: 'fake-token',
        durationSeconds: 180,
        redScore: 1,
        blueScore: 0,
        winner: 'red',
        participants: [
          { userId: 'rep-host-uuid', team: 'red', goals: 1, assists: 0, saves: 0, isMvp: true },
          {
            userId: 'player-attacker-uuid',
            team: 'blue',
            goals: 0,
            assists: 0,
            saves: 0,
            isMvp: false
          }
        ]
      })
    );
    const reportErr = await attacker.waitFor((m) => m.type === 'RANKED_MATCH_RESULT');
    expect(reportErr.success).toBe(false);
    expect(verifySpy).not.toHaveBeenCalled();

    // 5. Legitimate host can still start ranked match using its stored hostAccessToken
    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_START',
        roomId,
        participantUserIds: ['rep-host-uuid', 'player-attacker-uuid']
      })
    );
    const started = await host.waitFor((m) => m.type === 'RANKED_MATCH_TOKEN');
    expect(started.matchToken).toBeTruthy();
    expect(verifySpy).toHaveBeenCalledWith('secret-host-jwt-token');
  });

  it('preserves WebRTC SIGNAL forwarding with immutable server-assigned peerIds', async () => {
    const srv = await createTestServer();
    cleanups.push(() => srv.close());

    const host = await connectClient(srv.url);
    const guest = await connectClient(srv.url);
    cleanups.push(
      () => host.ws.close(),
      () => guest.ws.close()
    );

    // Even if guest sends a spoofed peerId field on SIGNAL, server stamps fromPeerId with guest's immutable peerId
    guest.ws.send(
      JSON.stringify({
        type: 'SIGNAL',
        peerId: 'spoofed-peer-id',
        targetPeerId: host.peerId,
        data: { type: 'offer', sdp: 'v=0' }
      })
    );

    const relayed = await host.waitFor((m) => m.type === 'SIGNAL');
    expect(relayed.fromPeerId).toBe(guest.peerId);
    expect(relayed.senderPeerId).toBe(guest.peerId);
    expect(relayed.targetPeerId).toBe(host.peerId);
    expect(relayed.data).toEqual({ type: 'offer', sdp: 'v=0' });
  });
});
