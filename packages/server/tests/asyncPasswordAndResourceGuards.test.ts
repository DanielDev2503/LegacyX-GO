import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { RoomRegistry, hashPasswordAsync, verifyPasswordAsync } from '../src/rooms/RoomRegistry.js';
import {
  setupSignalingServer,
  registry,
  type SignalingServerOptions
} from '../src/signalingServer.js';
import { createHttpServer, startSignalingServer, MAX_WS_PAYLOAD_BYTES } from '../src/index.js';

async function createTestServer(opts?: SignalingServerOptions) {
  const httpServer = http.createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const wss = new WebSocketServer({ server: httpServer, maxPayload: MAX_WS_PAYLOAD_BYTES });
  const handle = setupSignalingServer(wss, opts);

  return {
    url: `ws://127.0.0.1:${port}`,
    wss,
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

  const waitFor = (pred: (m: any) => boolean, timeoutMs = 4000) => {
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

describe('Async Password Hashing & Connection Resource Guards', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  describe('1. Async crypto.scrypt password hashing in RoomRegistry', () => {
    it('hashes and verifies room passwords asynchronously without storing plaintext', async () => {
      const localRegistry = new RoomRegistry();
      const room = await localRegistry.createRoomAsync('host-async-1', {
        name: 'Private Async Room',
        stadiumId: 'mediano',
        maxPlayers: 6,
        password: 'SuperSecretPassword!42'
      });

      expect(room.hasPassword).toBe(true);
      expect(room.passwordHash).toBeTruthy();
      expect(room.passwordHash).not.toContain('SuperSecretPassword!42');
      expect(room.passwordHash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{64}$/);

      const wrongJoin = await localRegistry.joinRoomAsync('guest-1', room.id, 'wrong-pass');
      expect(wrongJoin).toEqual({ ok: false, code: 'INVALID_PASSWORD' });

      const rightJoin = await localRegistry.joinRoomAsync(
        'guest-1',
        room.id,
        'SuperSecretPassword!42'
      );
      expect(rightJoin.ok).toBe(true);

      // Update password asynchronously
      await localRegistry.updateRoomAsync(room.id, { password: 'NewPassword#99' });
      const oldPassAfterUpdate = await localRegistry.joinRoomAsync(
        'guest-2',
        room.id,
        'SuperSecretPassword!42'
      );
      expect(oldPassAfterUpdate).toEqual({ ok: false, code: 'INVALID_PASSWORD' });

      const newPassAfterUpdate = await localRegistry.joinRoomAsync(
        'guest-2',
        room.id,
        'NewPassword#99'
      );
      expect(newPassAfterUpdate.ok).toBe(true);

      // Remove password
      await localRegistry.updateRoomAsync(room.id, { isPrivate: false });
      expect(room.hasPassword).toBe(false);
      expect(room.passwordHash).toBeNull();
      expect(localRegistry.joinRoom('guest-3', room.id).ok).toBe(true);
    });

    it('rejects malformed stored hashes safely and forbids synchronous password hashing', async () => {
      const validHash = await hashPasswordAsync('correct-horse');
      expect(await verifyPasswordAsync('correct-horse', validHash)).toBe(true);
      expect(await verifyPasswordAsync('wrong-horse', validHash)).toBe(false);
      expect(await verifyPasswordAsync('anything', 'malformed-no-colon')).toBe(false);
      expect(await verifyPasswordAsync('anything', 'salt:not-valid-hex-zz')).toBe(false);
      expect(await verifyPasswordAsync('anything', ':deadbeef')).toBe(false);

      const localRegistry = new RoomRegistry();
      expect(() =>
        localRegistry.createRoom('host-sync', {
          name: 'Should Reject Sync Password',
          stadiumId: 'mediano',
          maxPlayers: 4,
          password: 'sync-not-allowed'
        })
      ).toThrow(/createRoomAsync/);
    });
  });

  describe('2. Per-socket password rate limits, concurrency cap & heartbeat responsiveness', () => {
    it('rate-limits password operations in CREATE_ROOM, UPDATE_ROOM, and JOIN_ROOM with structured ERROR', async () => {
      const srv = await createTestServer({
        passwordRateLimitMax: 2,
        passwordRateLimitWindowMs: 5_000
      });
      cleanups.push(() => srv.close());

      const host = await connectClient(srv.url);
      const guest = await connectClient(srv.url);
      cleanups.push(
        () => host.ws.close(),
        () => guest.ws.close()
      );

      // Host uses 1st quota slot on CREATE_ROOM with password
      host.ws.send(
        JSON.stringify({
          type: 'CREATE_ROOM',
          name: 'Rate Limited Room',
          stadiumId: 'mediano',
          maxPlayers: 6,
          password: 'pass-1'
        })
      );
      const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
      const roomId = created.roomId as string;

      // Host uses 2nd quota slot on UPDATE_ROOM with password
      guest.drain();
      host.ws.send(
        JSON.stringify({
          type: 'UPDATE_ROOM',
          roomId,
          password: 'pass-2'
        })
      );
      await guest.waitFor((m) => m.type === 'room_list');

      // Host's 3rd password op within window must be rate-limited
      host.ws.send(
        JSON.stringify({
          type: 'UPDATE_ROOM',
          roomId,
          password: 'pass-3'
        })
      );
      const updateRateErr = await host.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'RATE_LIMITED'
      );
      expect(updateRateErr.code).toBe('RATE_LIMITED');
      expect(updateRateErr.retryAfterMs).toBeGreaterThan(0);

      // Guest tries wrong password twice (uses 2 quota slots), 3rd attempt must be rate-limited
      guest.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, password: 'bad-1' }));
      const err1 = await guest.waitFor((m) => m.type === 'ERROR');
      expect(err1.code).toBe('INVALID_PASSWORD');

      guest.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, password: 'bad-2' }));
      const err2 = await guest.waitFor((m) => m.type === 'ERROR');
      expect(err2.code).toBe('INVALID_PASSWORD');

      guest.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomId, password: 'pass-2' }));
      const joinRateErr = await guest.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'RATE_LIMITED'
      );
      expect(joinRateErr.code).toBe('RATE_LIMITED');
      expect(joinRateErr.retryAfterMs).toBeGreaterThan(0);
    });

    it('keeps PING heartbeats responsive during concurrent password-protected CREATE_ROOM and JOIN_ROOM bursts', async () => {
      const srv = await createTestServer({
        passwordRateLimitMax: 20,
        maxConcurrentPasswordOps: 4,
        maxPendingPasswordOps: 32
      });
      cleanups.push(() => srv.close());

      const pinger = await connectClient(srv.url);
      const hosts = await Promise.all(Array.from({ length: 6 }, () => connectClient(srv.url)));
      cleanups.push(() => pinger.ws.close(), ...hosts.map((h) => () => h.ws.close()));

      // Fire 6 concurrent password-protected room creations
      const createPromises = hosts.map((h, idx) => {
        h.ws.send(
          JSON.stringify({
            type: 'CREATE_ROOM',
            name: `Burst Room ${idx}`,
            stadiumId: 'mediano',
            maxPlayers: 4,
            password: `burst-secret-${idx}`
          })
        );
        return h.waitFor((m) => m.type === 'ROOM_CREATED');
      });

      // Immediately send PING heartbeats on another socket while scrypt runs off-thread
      const pingLatencies: number[] = [];
      for (let i = 0; i < 4; i++) {
        const sentAt = Date.now();
        pinger.ws.send(JSON.stringify({ type: 'PING', clientSentAt: sentAt }));
        const pong = await pinger.waitFor((m) => m.type === 'pong' && m.clientSentAt === sentAt);
        expect(pong.type).toBe('pong');
        pingLatencies.push(Date.now() - sentAt);
      }

      const createdRooms = await Promise.all(createPromises);
      expect(createdRooms).toHaveLength(6);
      // Every heartbeat should complete well under 500ms even during concurrent scrypt hashing
      expect(Math.max(...pingLatencies)).toBeLessThan(500);
    });

    it('enforces global in-process concurrency cap and rejects overflow with SERVER_BUSY', async () => {
      const srv = await createTestServer({
        passwordRateLimitMax: 10,
        maxConcurrentPasswordOps: 1,
        maxPendingPasswordOps: 0
      });
      cleanups.push(() => srv.close());

      const clients = await Promise.all(Array.from({ length: 4 }, () => connectClient(srv.url)));
      cleanups.push(...clients.map((c) => () => c.ws.close()));

      const outcomes = await Promise.all(
        clients.map((c, idx) => {
          c.ws.send(
            JSON.stringify({
              type: 'CREATE_ROOM',
              name: `Cap Room ${idx}`,
              stadiumId: 'mediano',
              maxPlayers: 4,
              password: `cap-pass-${idx}`
            })
          );
          return c.waitFor(
            (m) => m.type === 'ROOM_CREATED' || (m.type === 'ERROR' && m.code === 'SERVER_BUSY')
          );
        })
      );

      const createdCount = outcomes.filter((m) => m.type === 'ROOM_CREATED').length;
      const busyCount = outcomes.filter(
        (m) => m.type === 'ERROR' && m.code === 'SERVER_BUSY'
      ).length;
      expect(createdCount).toBeGreaterThanOrEqual(1);
      expect(busyCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. WebSocket maxPayload protocol guard', () => {
    it('closes sockets sending frames larger than MAX_WS_PAYLOAD_BYTES with close code 1009', async () => {
      const httpServer = createHttpServer();
      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
      const addr = httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const wss = startSignalingServer(port, httpServer);
      cleanups.push(async () => {
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // Ignore
          }
        }
        await new Promise<void>((resolve) => wss.close(() => resolve()));
      });

      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });

      const closeCode = await new Promise<number>((resolve) => {
        ws.once('close', (code) => resolve(code));
        // Send a payload exceeding 65,536 bytes
        const oversized = JSON.stringify({
          type: 'PING',
          pad: 'x'.repeat(MAX_WS_PAYLOAD_BYTES + 4096)
        });
        ws.send(oversized);
      });

      expect(closeCode).toBe(1009);
    });
  });

  describe('4. HTTP oversized JSON body rejection on /api/ endpoints', () => {
    it('returns HTTP 413 with Connection: close for oversized POST to /api/social/dm-privacy', async () => {
      const server = createHttpServer();
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      cleanups.push(
        () =>
          new Promise<void>((resolve) => {
            if (server.listening) server.close(() => resolve());
            else resolve();
          })
      );

      const responseText = await new Promise<string>((resolve, reject) => {
        const socket = net.connect({ host: '127.0.0.1', port });
        let received = '';
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve(received);
        };
        socket.on('connect', () => {
          socket.write(
            'POST /api/social/dm-privacy HTTP/1.1\r\n' +
              `Host: 127.0.0.1:${port}\r\n` +
              'Content-Type: application/json\r\n' +
              'Content-Length: 300000\r\n' +
              'Connection: keep-alive\r\n\r\n'
          );
        });
        socket.on('data', (chunk) => {
          received += chunk.toString('utf8');
        });
        socket.on('close', finish);
        socket.on('end', finish);
        socket.on('error', (err) => {
          if (received.length > 0) finish();
          else if (!settled) {
            settled = true;
            reject(err);
          }
        });
      });

      expect(responseText).toMatch(/^HTTP\/1\.1 413 /);
      expect(responseText.toLowerCase()).toContain('connection: close');
    });
  });

  describe('5. Immutable peerId under random peerId flood', () => {
    it('keeps peerSockets bounded to 1 entry per socket despite thousands of random msg.peerId values', async () => {
      const srv = await createTestServer();
      cleanups.push(() => srv.close());

      const host = await connectClient(srv.url);
      const attacker = await connectClient(srv.url);
      cleanups.push(() => host.ws.close());

      host.ws.send(
        JSON.stringify({
          type: 'CREATE_ROOM',
          name: 'Unbreakable Room',
          stadiumId: 'mediano',
          maxPlayers: 6
        })
      );
      const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
      const roomId = created.roomId as string;
      const hostSocketRef = srv.handle.peerSockets.get(host.peerId);

      // Flood 200 messages with random peerIds plus the victim host's peerId
      for (let i = 0; i < 200; i++) {
        attacker.ws.send(
          JSON.stringify({
            type: 'PING',
            peerId: i === 0 ? host.peerId : `spoof-random-${i}`,
            clientSentAt: i
          })
        );
      }
      await attacker.waitFor((m) => m.type === 'pong' && m.clientSentAt === 199);

      expect(srv.handle.peerSockets.size).toBe(2);
      expect(srv.handle.peerSockets.get(host.peerId)).toBe(hostSocketRef);

      // Attacker sends CLOSE_ROOM with host's peerId and disconnects
      attacker.ws.send(JSON.stringify({ type: 'CLOSE_ROOM', roomId, peerId: host.peerId }));
      await new Promise<void>((resolve) => {
        attacker.ws.once('close', () => resolve());
        attacker.ws.close();
      });
      await new Promise((r) => setTimeout(r, 50));

      expect(srv.handle.peerSockets.size).toBe(1);
      expect(srv.handle.peerSockets.get(host.peerId)).toBe(hostSocketRef);
      expect(registry.getRoomById(roomId)?.name).toBe('Unbreakable Room');
    });
  });

  describe('6. ROOM_PING_PROBE per-socket and global caps + disconnect cleanup', () => {
    it('caps pendingPingProbes per socket and globally, and clears all timers on disconnect', async () => {
      const srv = await createTestServer({
        pingProbeTimeoutMs: 10_000,
        maxPendingProbesPerSocket: 4,
        maxPendingProbesGlobal: 6
      });
      cleanups.push(() => srv.close());

      const host = await connectClient(srv.url);
      const attackerA = await connectClient(srv.url);
      const attackerB = await connectClient(srv.url);
      cleanups.push(
        () => host.ws.close(),
        () => attackerB.ws.close()
      );

      host.ws.send(
        JSON.stringify({
          type: 'CREATE_ROOM',
          name: 'Probe Target Room',
          stadiumId: 'mediano',
          maxPlayers: 6
        })
      );
      const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');
      const roomId = created.roomId as string;

      // Attacker A floods 20 unique probeIds -> capped at 4
      for (let i = 0; i < 20; i++) {
        attackerA.ws.send(
          JSON.stringify({
            type: 'ROOM_PING_PROBE',
            roomId,
            probeId: `flood-a-${i}`,
            clientSentAt: Date.now()
          })
        );
      }

      const limitErrA = await attackerA.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'PROBE_LIMIT_EXCEEDED'
      );
      expect(limitErrA.code).toBe('PROBE_LIMIT_EXCEEDED');
      await new Promise((r) => setTimeout(r, 40));
      expect(srv.handle.pendingPingProbes.size).toBe(4);

      // Attacker B sends 5 unique probeIds -> global cap of 6 allows only 2 more
      for (let i = 0; i < 5; i++) {
        attackerB.ws.send(
          JSON.stringify({
            type: 'ROOM_PING_PROBE',
            roomId,
            probeId: `flood-b-${i}`,
            clientSentAt: Date.now()
          })
        );
      }
      const limitErrB = await attackerB.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'PROBE_LIMIT_EXCEEDED'
      );
      expect(limitErrB.code).toBe('PROBE_LIMIT_EXCEEDED');
      await new Promise((r) => setTimeout(r, 40));
      expect(srv.handle.pendingPingProbes.size).toBe(6);

      // Disconnecting attacker A cleans up its 4 pending probes immediately
      await new Promise<void>((resolve) => {
        attackerA.ws.once('close', () => resolve());
        attackerA.ws.close();
      });
      await new Promise((r) => setTimeout(r, 40));
      expect(srv.handle.pendingPingProbes.size).toBe(2);

      // Disconnecting attacker B cleans up the remaining 2 pending probes
      await new Promise<void>((resolve) => {
        attackerB.ws.once('close', () => resolve());
        attackerB.ws.close();
      });
      await new Promise((r) => setTimeout(r, 40));
      expect(srv.handle.pendingPingProbes.size).toBe(0);
    });
  });

  describe('7. Outbound ws.bufferedAmount backpressure guards', () => {
    it('skips droppable room_list broadcasts above soft watermark and terminates sockets above hard watermark', async () => {
      const srv = await createTestServer({
        softBufferedAmountBytes: 1024,
        hardBufferedAmountBytes: 4096
      });
      cleanups.push(() => srv.close());

      const healthy = await connectClient(srv.url);
      const slow = await connectClient(srv.url);
      cleanups.push(
        () => healthy.ws.close(),
        () => slow.ws.close()
      );

      const slowServerSocket = srv.handle.peerSockets.get(slow.peerId)!;
      expect(slowServerSocket).toBeDefined();

      // Simulate slow socket above soft watermark (2048 bytes) but below hard watermark (4096 bytes)
      let simulatedBufferedAmount = 2048;
      Object.defineProperty(slowServerSocket, 'bufferedAmount', {
        configurable: true,
        get: () => simulatedBufferedAmount
      });

      const sendSpy = vi.spyOn(slowServerSocket, 'send');
      const terminateSpy = vi.spyOn(slowServerSocket, 'terminate');

      healthy.drain();
      slow.drain();

      // Broadcast room_list 3 times -> healthy receives all 3, slow receives 0 and is NOT terminated yet
      srv.handle.broadcastRoomList();
      srv.handle.broadcastRoomList();
      srv.handle.broadcastRoomList();

      await healthy.waitFor((m) => m.type === 'room_list');
      await new Promise((r) => setTimeout(r, 50));

      expect(sendSpy).not.toHaveBeenCalled();
      expect(terminateSpy).not.toHaveBeenCalled();
      expect(slow.getQueued().filter((m) => m.type === 'room_list')).toHaveLength(0);

      // Now push slow socket above hard watermark (8192 bytes) -> next broadcast terminates it
      simulatedBufferedAmount = 8192;
      srv.handle.broadcastRoomList();

      expect(terminateSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy).not.toHaveBeenCalled();
    });
  });
});
