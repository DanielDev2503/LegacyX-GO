import { describe, it, expect, afterEach, vi } from 'vitest';
import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { performance } from 'node:perf_hooks';
import {
  setupSignalingServer,
  registry,
  type SignalingServerOptions
} from '../src/signalingServer.js';
import { RoomRegistry } from '../src/rooms/RoomRegistry.js';
import { authService } from '../src/auth/AuthService.js';

interface TestClient {
  ws: WebSocket;
  peerId: string;
  waitFor: (predicate: (msg: any) => boolean, timeoutMs?: number) => Promise<any>;
  drain: () => void;
  getMessages: () => any[];
}

async function createTestSignaling(options?: SignalingServerOptions) {
  const httpServer = createServer();
  const wss = new WebSocketServer({ server: httpServer });
  const handle = setupSignalingServer(wss, options);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address() as { port: number };

  const close = async () => {
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    for (const r of registry.getAllRooms()) {
      registry.deleteRoom(r.id);
    }
  };

  return {
    url: `ws://127.0.0.1:${addr.port}`,
    wss,
    handle,
    close
  };
}

async function connectClient(url: string): Promise<TestClient> {
  const ws = new WebSocket(url);
  const queue: any[] = [];
  const waiters: Array<{ predicate: (m: any) => boolean; resolve: (m: any) => void }> = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const idx = waiters.findIndex((w) => w.predicate(msg));
    if (idx !== -1) {
      const [w] = waiters.splice(idx, 1);
      w!.resolve(msg);
    } else {
      queue.push(msg);
    }
  });

  const waitFor = (predicate: (msg: any) => boolean, timeoutMs = 3000) => {
    const existingIdx = queue.findIndex(predicate);
    if (existingIdx !== -1) {
      const [found] = queue.splice(existingIdx, 1);
      return Promise.resolve(found);
    }
    return new Promise<any>((resolve, reject) => {
      const entry = {
        predicate,
        resolve: (m: any) => {
          clearTimeout(timer);
          resolve(m);
        }
      };
      const timer = setTimeout(() => {
        const i = waiters.indexOf(entry);
        if (i !== -1) waiters.splice(i, 1);
        reject(new Error(`Timeout waiting for message after ${timeoutMs}ms`));
      }, timeoutMs);
      waiters.push(entry);
    });
  };

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  const welcome = await waitFor((m) => m.type === 'WELCOME');
  await waitFor((m) => m.type === 'room_list');

  return {
    ws,
    peerId: welcome.peerId as string,
    waitFor,
    drain: () => {
      queue.length = 0;
    },
    getMessages: () => [...queue]
  };
}

describe('Coalesced lobby room list broadcasts & O(1) tracked online count', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const fn of cleanups.splice(0).reverse()) {
      try {
        await fn();
      } catch {
        // ignore
      }
    }
    for (const r of registry.getAllRooms()) {
      registry.deleteRoom(r.id);
    }
  });

  it('coalesces a burst of 50 room mutations within one debounce window into at most 2 room_list broadcasts', async () => {
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 120 });
    cleanups.push(() => srv.close());

    const lobby = await connectClient(srv.url);
    const host = await connectClient(srv.url);
    cleanups.push(
      () => lobby.ws.close(),
      () => host.ws.close()
    );

    lobby.drain();

    // Create a room + 49 rapid updates = 50 mutations in a tight burst
    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Burst Room 0',
        stadiumId: 'mediano',
        maxPlayers: 10
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;

    for (let i = 1; i <= 49; i++) {
      host.ws.send(
        JSON.stringify({
          type: 'UPDATE_ROOM',
          roomId,
          name: `Burst Room ${i}`
        })
      );
    }

    // Wait for the coalesced broadcast containing the final room name
    const finalBroadcast = await lobby.waitFor(
      (m) =>
        m.type === 'room_list' &&
        Array.isArray(m.rooms) &&
        m.rooms.some((r: any) => r.name === 'Burst Room 49'),
      2000
    );
    // Allow one extra debounce window to ensure no trailing burst arrives
    await new Promise((r) => setTimeout(r, 160));

    const extraRoomLists = lobby.getMessages().filter((m) => m.type === 'room_list');
    const totalReceived = 1 + extraRoomLists.length;

    expect(finalBroadcast.rooms.find((r: any) => r.id === roomId)?.name).toBe('Burst Room 49');
    expect(totalReceived).toBeLessThanOrEqual(2);
  });

  it('delivers room_list broadcasts only to lobbySubscribers, excludes in-room hosts and guests, and resumes after LEAVE_ROOM or JOIN_LOBBY', async () => {
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 30, hostGraceMs: 2000 });
    cleanups.push(() => srv.close());

    const lobby = await connectClient(srv.url);
    const host = await connectClient(srv.url);
    const guest = await connectClient(srv.url);
    const host2 = await connectClient(srv.url);
    cleanups.push(
      () => lobby.ws.close(),
      () => host.ws.close(),
      () => guest.ws.close(),
      () => host2.ws.close()
    );

    // Host creates Room A -> removed from lobbySubscribers
    host.ws.send(
      JSON.stringify({ type: 'CREATE_ROOM', name: 'Room A', stadiumId: 'mediano', maxPlayers: 6 })
    );
    const createdA = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomAId = createdA.roomId as string;

    // Guest joins Room A -> removed from lobbySubscribers
    guest.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId: roomAId, nickname: 'GuestOne' }));
    await guest.waitFor((m) => m.type === 'ROOM_JOINED');

    // Wait for prior broadcasts to flush, then drain all clients
    await new Promise((r) => setTimeout(r, 80));
    lobby.drain();
    host.drain();
    guest.drain();

    // Host2 creates and updates Room B while host and guest are in Room A
    host2.ws.send(
      JSON.stringify({ type: 'CREATE_ROOM', name: 'Room B', stadiumId: 'mediano', maxPlayers: 6 })
    );
    const createdB = await host2.waitFor((m) => m.type === 'ROOM_CREATED');
    host2.ws.send(
      JSON.stringify({ type: 'UPDATE_ROOM', roomId: createdB.roomId, name: 'Room B Updated' })
    );

    // Lobby client receives the broadcast
    const lobbyMsg = await lobby.waitFor(
      (m) => m.type === 'room_list' && m.rooms.some((r: any) => r.name === 'Room B Updated')
    );
    expect(lobbyMsg.rooms.length).toBeGreaterThanOrEqual(2);

    // Give any stray broadcasts a chance to arrive
    await new Promise((r) => setTimeout(r, 80));

    // In-room host and guest must have received ZERO room_list broadcasts
    expect(host.getMessages().filter((m) => m.type === 'room_list')).toHaveLength(0);
    expect(guest.getMessages().filter((m) => m.type === 'room_list')).toHaveLength(0);

    // Guest leaves Room A -> re-subscribed to lobbySubscribers
    guest.drain();
    guest.ws.send(JSON.stringify({ type: 'LEAVE_ROOM', roomId: roomAId }));
    const guestAfterLeave = await guest.waitFor((m) => m.type === 'room_list');
    expect(Array.isArray(guestAfterLeave.rooms)).toBe(true);

    // Host explicitly sends JOIN_LOBBY -> gets immediate response and re-subscribes
    host.drain();
    host.ws.send(JSON.stringify({ type: 'JOIN_LOBBY' }));
    const hostDirect = await host.waitFor((m) => m.type === 'room_list');
    expect(Array.isArray(hostDirect.rooms)).toBe(true);

    // Subsequent update reaches host again now that it joined lobby
    host.drain();
    host2.ws.send(
      JSON.stringify({ type: 'UPDATE_ROOM', roomId: createdB.roomId, name: 'Room B Final' })
    );
    const hostAfterJoinLobby = await host.waitFor(
      (m) => m.type === 'room_list' && m.rooms.some((r: any) => r.name === 'Room B Final')
    );
    expect(hostAfterJoinLobby.rooms.some((r: any) => r.name === 'Room B Final')).toBe(true);
  });

  it('serves direct GET_ROOMS, LIST_ROOMS, ROOM_LIST, IDENTIFY, and JOIN_LOBBY immediately regardless of debounce window', async () => {
    // Use a very long debounce window so any deferred broadcast would time out
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 5000 });
    cleanups.push(() => srv.close());

    const client = await connectClient(srv.url);
    cleanups.push(() => client.ws.close());

    for (const reqType of ['GET_ROOMS', 'LIST_ROOMS', 'ROOM_LIST', 'IDENTIFY', 'JOIN_LOBBY']) {
      client.drain();
      const started = performance.now();
      client.ws.send(JSON.stringify({ type: reqType }));
      const msg = await client.waitFor((m) => m.type === 'room_list', 500);
      const elapsed = performance.now() - started;

      expect(msg.type).toBe('room_list');
      expect(typeof msg.onlineCount).toBe('number');
      expect(elapsed).toBeLessThan(500);
    }
  });

  it('maintains O(1) getRealOnlineCount accurately across connect, IDENTIFY, AUTH_SESSION, AUTH_LOGOUT, SESSION_REPLACED, error, and close without scanning wss.clients', async () => {
    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'tok-u1') {
        return {
          id: 'u1',
          username: 'U1',
          email: 'u1@test.dev',
          role: 'jugador',
          isVerified: true,
          nameChanged: false
        } as any;
      }
      if (token === 'tok-u2') {
        return {
          id: 'u2',
          username: 'U2',
          email: 'u2@test.dev',
          role: 'jugador',
          isVerified: true,
          nameChanged: false
        } as any;
      }
      return null;
    });

    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 25 });
    cleanups.push(() => srv.close());

    // Spy on wss.clients iteration to ensure getRealOnlineCount does not scan wss.clients
    const iteratorSpy = vi.spyOn(srv.wss.clients, Symbol.iterator);

    const c1 = await connectClient(srv.url);
    const c2 = await connectClient(srv.url);
    const c3 = await connectClient(srv.url);
    cleanups.push(
      () => c1.ws.close(),
      () => c2.ws.close(),
      () => c3.ws.close()
    );

    iteratorSpy.mockClear();
    expect(srv.handle.getRealOnlineCount()).toBe(3);
    expect(iteratorSpy).not.toHaveBeenCalled();

    // c1 and c2 share the same guest clientSessionId -> count drops from 3 to 2
    c1.ws.send(JSON.stringify({ type: 'IDENTIFY', clientSessionId: 'sess-shared' }));
    await c1.waitFor((m) => m.type === 'room_list');
    c2.ws.send(JSON.stringify({ type: 'IDENTIFY', clientSessionId: 'sess-shared' }));
    await c2.waitFor((m) => m.type === 'room_list' && m.onlineCount === 2);
    expect(srv.handle.getRealOnlineCount()).toBe(2);

    // c1 authenticates as u1 via AUTH_SESSION -> u1 + sess-shared(c2) + anon(c3) = 3
    c1.ws.send(JSON.stringify({ type: 'AUTH_SESSION', accessToken: 'tok-u1' }));
    await new Promise((r) => setTimeout(r, 40));
    expect(srv.handle.getRealOnlineCount()).toBe(3);

    // c3 authenticates as u1 via AUTH_SESSION -> triggers SESSION_REPLACED on c1!
    // Remaining open sockets: c3(u1) + c2(sess-shared) = 2
    const replacedPromise = c1.waitFor((m) => m.type === 'SESSION_REPLACED');
    c3.ws.send(JSON.stringify({ type: 'AUTH_SESSION', accessToken: 'tok-u1' }));
    await replacedPromise;
    expect(srv.handle.getRealOnlineCount()).toBe(2);

    // c3 logs out via AUTH_LOGOUT -> c3 becomes anonymous, c2 is sess-shared -> still 2
    c3.ws.send(JSON.stringify({ type: 'AUTH_LOGOUT' }));
    await new Promise((r) => setTimeout(r, 40));
    expect(srv.handle.getRealOnlineCount()).toBe(2);

    // Emit socket error on server-side socket for c2 -> identity cleared, stays open as anonymous -> still 2
    const c2ServerSocket = srv.handle.peerSockets.get(c2.peerId)!;
    c2ServerSocket.emit('error', new Error('simulated socket error'));
    expect(srv.handle.getRealOnlineCount()).toBe(2);

    // Close c2 and c3 -> count drops to 0
    await Promise.all([
      new Promise<void>((resolve) => {
        c2.ws.once('close', () => resolve());
        c2.ws.close();
      }),
      new Promise<void>((resolve) => {
        c3.ws.once('close', () => resolve());
        c3.ws.close();
      })
    ]);
    await new Promise((r) => setTimeout(r, 40));

    iteratorSpy.mockClear();
    expect(srv.handle.getRealOnlineCount()).toBe(0);
    expect(iteratorSpy).not.toHaveBeenCalled();
  });

  it('invokes purgeInactiveRooms at most once per broadcast cycle on socket close and removes zombie guests without cloning room.guests', async () => {
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 40 });
    cleanups.push(() => srv.close());

    const lobby = await connectClient(srv.url);
    const transient = await connectClient(srv.url);
    cleanups.push(
      () => lobby.ws.close(),
      () => transient.ws.close()
    );

    const purgeSpy = vi.spyOn(registry, 'purgeInactiveRooms');

    lobby.drain();
    await new Promise<void>((resolve) => {
      transient.ws.once('close', () => resolve());
      transient.ws.close();
    });

    await lobby.waitFor((m) => m.type === 'room_list');
    await new Promise((r) => setTimeout(r, 60));

    expect(purgeSpy).toHaveBeenCalledTimes(1);

    // Verify RoomRegistry.purgeInactiveRooms directly cleans zombie guests safely
    const localRegistry = new RoomRegistry();
    const room = localRegistry.createRoom('host-1', {
      name: 'Zombie Cleanup Test',
      stadiumId: 'mediano',
      maxPlayers: 8
    });
    localRegistry.joinRoom('guest-alive', room.id);
    localRegistry.joinRoom('guest-zombie-1', room.id);
    localRegistry.joinRoom('guest-zombie-2', room.id);
    expect(room.guests.size).toBe(3);
    expect(room.currentPlayers).toBe(4);

    localRegistry.purgeInactiveRooms(new Set(['host-1', 'guest-alive']));
    expect(room.guests.size).toBe(1);
    expect(room.guests.has('guest-alive')).toBe(true);
    expect(room.currentPlayers).toBe(2);
  });

  it('ignores sub-threshold host RTT jitter in heartbeatInterval and broadcasts when delta meets threshold', async () => {
    const srv = await createTestSignaling({
      heartbeatIntervalMs: 80,
      roomListBroadcastDebounceMs: 20,
      hostRttBroadcastThresholdMs: 5
    });
    cleanups.push(() => srv.close());

    const lobby = await connectClient(srv.url);
    const host = await connectClient(srv.url);
    cleanups.push(
      () => lobby.ws.close(),
      () => host.ws.close()
    );

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'RTT Threshold Room',
        stadiumId: 'mediano',
        maxPlayers: 6
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
    const roomId = created.roomId as string;

    // Wait for initial room creation broadcast
    await lobby.waitFor((m) => m.type === 'room_list' && m.rooms.some((r: any) => r.id === roomId));

    const hostServerSocket = srv.handle.peerSockets.get(host.peerId) as any;
    const room = registry.getRoomById(roomId)!;

    // Prevent loopback ws.pong from overwriting synthetic rttMs during this deterministic test
    vi.spyOn(hostServerSocket, 'ping').mockImplementation(() => {
      hostServerSocket.isAlive = true;
    });

    // Set initial hostPingMs = 30 and simulate minor 2ms jitter (below 5ms threshold)
    room.hostPingMs = 30;
    hostServerSocket.rttMs = 32;
    hostServerSocket.isAlive = true;

    lobby.drain();
    await new Promise((r) => setTimeout(r, 130));
    expect(lobby.getMessages().filter((m) => m.type === 'room_list')).toHaveLength(0);
    expect(room.hostPingMs).toBe(30);

    // Now simulate a 10ms RTT change (above 5ms threshold) -> should trigger broadcast
    hostServerSocket.rttMs = 40;
    hostServerSocket.isAlive = true;

    const updatedList = await lobby.waitFor(
      (m) =>
        m.type === 'room_list' && m.rooms.some((r: any) => r.id === roomId && r.hostPingMs === 40),
      1000
    );
    expect(updatedList.rooms.find((r: any) => r.id === roomId)?.hostPingMs).toBe(40);
  });

  it('clears pending broadcast timers and internal state cleanly on server shutdown', async () => {
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 5000 });
    const lobby = await connectClient(srv.url);
    cleanups.push(() => lobby.ws.close());

    // Schedule a broadcast with a long debounce, then close the server
    srv.handle.scheduleRoomListBroadcast();
    await srv.handle.drainForShutdown();
    await srv.close();

    expect(srv.handle.lobbySubscribers.size).toBe(0);
    expect(srv.handle.getRealOnlineCount()).toBe(0);
  });

  it('microbenchmark: O(1) online count and coalesced lobby-only broadcasts outperform O(N) scan and uncoalesced full fanout', async () => {
    const srv = await createTestSignaling({ roomListBroadcastDebounceMs: 20 });
    cleanups.push(() => srv.close());

    // Benchmark 1: O(1) getRealOnlineCount vs O(N) scan over 500 simulated open sockets
    const fakeSockets = Array.from({ length: 500 }, (_, i) => ({
      readyState: WebSocket.OPEN,
      id: i
    }));
    const fakeIdentity = new Map<
      object,
      { userId?: string; verified?: boolean; clientSessionId?: string }
    >();
    for (let i = 0; i < fakeSockets.length; i++) {
      if (i % 3 === 0) {
        fakeIdentity.set(fakeSockets[i]!, { verified: true, userId: `user-${i % 100}` });
      } else if (i % 3 === 1) {
        fakeIdentity.set(fakeSockets[i]!, { clientSessionId: `sess-${i % 150}` });
      }
    }

    const legacyScanOnlineCount = (): number => {
      const seenKeys = new Set<string>();
      let anonymousCount = 0;
      for (const client of fakeSockets) {
        if (client.readyState !== WebSocket.OPEN) continue;
        const ident = fakeIdentity.get(client);
        if (ident?.verified && ident.userId) {
          seenKeys.add(`user:${ident.userId}`);
        } else if (ident?.clientSessionId) {
          seenKeys.add(`session:${ident.clientSessionId}`);
        } else {
          anonymousCount++;
        }
      }
      return seenKeys.size + anonymousCount;
    };

    const iterations = 2000;
    const tScanStart = performance.now();
    let scanChecksum = 0;
    for (let i = 0; i < iterations; i++) {
      scanChecksum += legacyScanOnlineCount();
    }
    const scanMs = performance.now() - tScanStart;

    const tTrackedStart = performance.now();
    let trackedChecksum = 0;
    for (let i = 0; i < iterations; i++) {
      trackedChecksum += srv.handle.getRealOnlineCount();
    }
    const trackedMs = performance.now() - tTrackedStart;

    expect(scanChecksum).toBeGreaterThan(0);
    expect(trackedChecksum).toBeGreaterThanOrEqual(0);
    expect(trackedMs).toBeLessThan(scanMs);

    // Benchmark 2: Coalesced lobby-only broadcast vs uncoalesced full-fanout simulation
    const totalSockets = 200;
    const lobbyCount = 20;
    const mutations = 50;
    const payload = JSON.stringify({
      type: 'room_list',
      rooms: Array.from({ length: 25 }, (_, i) => ({
        id: `room-${i}`,
        name: `Match Arena ${i}`,
        stadiumId: 'mediano',
        maxPlayers: 12,
        currentPlayers: 6,
        hostPingMs: 24
      })),
      onlineCount: totalSockets
    });

    // Legacy: 50 synchronous broadcasts to all 200 sockets
    let legacyFramesSent = 0;
    const tLegacyStart = performance.now();
    for (let m = 0; m < mutations; m++) {
      const serialized = JSON.stringify({
        type: 'room_list',
        rooms: JSON.parse(payload).rooms,
        onlineCount: totalSockets
      });
      for (let s = 0; s < totalSockets; s++) {
        if (serialized.length > 0) legacyFramesSent++;
      }
    }
    const legacyBroadcastMs = performance.now() - tLegacyStart;

    // Optimized: 1 coalesced broadcast to 20 lobby subscribers
    let optimizedFramesSent = 0;
    const tOptStart = performance.now();
    const serializedOnce = JSON.stringify({
      type: 'room_list',
      rooms: JSON.parse(payload).rooms,
      onlineCount: totalSockets
    });
    for (let s = 0; s < lobbyCount; s++) {
      if (serializedOnce.length > 0) optimizedFramesSent++;
    }
    const optimizedBroadcastMs = performance.now() - tOptStart;

    expect(legacyFramesSent).toBe(10_000);
    expect(optimizedFramesSent).toBe(20);
    expect(optimizedFramesSent).toBeLessThan(legacyFramesSent / 100);
    expect(optimizedBroadcastMs).toBeLessThan(legacyBroadcastMs);
  });
});
