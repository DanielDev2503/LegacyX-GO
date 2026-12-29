import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService, authService } from '../src/auth/AuthService.js';
import { setupSignalingServer } from '../src/signalingServer.js';

interface TestClient {
  ws: WebSocket;
  messages: any[];
  waitFor: (predicate: (msg: any) => boolean, timeoutMs?: number) => Promise<any>;
}

async function startTestServer() {
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as any).port;
  const wss = new WebSocketServer({ server: httpServer });
  setupSignalingServer(wss);

  return {
    url: `ws://127.0.0.1:${port}`,
    close: async () => {
      for (const c of wss.clients) {
        try {
          c.terminate();
        } catch {}
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  };
}

async function connectClient(url: string): Promise<TestClient> {
  const ws = new WebSocket(url);
  const messages: any[] = [];
  const waiters: Array<{ predicate: (msg: any) => boolean; resolve: (msg: any) => void }> = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    messages.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].predicate(msg)) {
        const w = waiters.splice(i, 1)[0];
        w.resolve(msg);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  const waitFor = (predicate: (msg: any) => boolean, timeoutMs = 4000) => {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for WS message. Received: ${JSON.stringify(messages)}`));
      }, timeoutMs);
      waiters.push({
        predicate,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });
  };

  await waitFor((m) => m.type === 'WELCOME');
  return { ws, messages, waitFor };
}

function makeVerifiedProfile(id: string, username: string) {
  return {
    id,
    username,
    displayName: username,
    email: `${username.toLowerCase()}@legacyx.gg`,
    role: 'jugador' as const,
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

describe('Match Progression Authentication & Claim Validation', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  const origServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = origServiceRoleKey;
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  describe('AuthService.grantMatchProgression unit checks', () => {
    it('rejects mismatched roomId, hostUserId, sub-60s elapsed wall-clock time, duplicate participants, and out-of-roster playerIds without calling RPC', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
      const svc = new AuthService();
      const baseNow = 1_700_000_000_000;
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseNow);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const hostId = '11111111-1111-1111-1111-111111111111';
      const guestId = '22222222-2222-2222-2222-222222222222';
      const intruderId = '99999999-9999-9999-9999-999999999999';

      const token = svc.issueMatchToken({
        roomId: 'ROOM01',
        hostUserId: hostId,
        stadiumId: 'mediano',
        participantUserIds: [hostId, guestId]
      });

      const validParticipants = [
        { playerId: hostId, won: true, draw: false, goals: 2, assists: 1, saves: 0, isMvp: true },
        { playerId: guestId, won: false, draw: false, goals: 1, assists: 0, saves: 1, isMvp: false }
      ];

      // 1. Immediate submission (< 60s elapsed wall-clock time) even with forged durationSeconds: 120
      const tooFastRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'ROOM01',
        hostUserId: hostId,
        mode: 'casual',
        durationSeconds: 120,
        participants: validParticipants
      });
      expect(tooFastRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Advance wall clock by 95 seconds
      nowSpy.mockReturnValue(baseNow + 95_000);

      // 2. Mismatched roomId
      const badRoomRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'OTHER1',
        hostUserId: hostId,
        mode: 'casual',
        durationSeconds: 90,
        participants: validParticipants
      });
      expect(badRoomRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 3. Mismatched hostUserId
      const badHostRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'ROOM01',
        hostUserId: guestId,
        mode: 'casual',
        durationSeconds: 90,
        participants: validParticipants
      });
      expect(badHostRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 4. Arbitrary playerId not in verified.participantUserIds
      const intruderRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'ROOM01',
        hostUserId: hostId,
        mode: 'casual',
        durationSeconds: 90,
        participants: [
          validParticipants[0],
          {
            playerId: intruderId,
            won: false,
            draw: false,
            goals: 0,
            assists: 0,
            saves: 0,
            isMvp: false
          }
        ]
      });
      expect(intruderRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 5. Duplicate playerId leaving fewer than 2 distinct participants
      const dupOnlyRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'ROOM01',
        hostUserId: hostId,
        mode: 'casual',
        durationSeconds: 90,
        participants: [validParticipants[0], validParticipants[0]]
      });
      expect(dupOnlyRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 6. Valid submission with inflated durationSeconds (600) and a duplicate entry -> clamped to 95s and deduplicated
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, players: [] }), { status: 200 })
      );
      const okRes = await svc.grantMatchProgression({
        matchToken: token,
        roomId: 'ROOM01',
        hostUserId: hostId,
        mode: 'casual',
        durationSeconds: 600,
        participants: [validParticipants[0], validParticipants[1], validParticipants[0]]
      });
      expect(okRes.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [, init] = fetchSpy.mock.calls[0];
      const rpcBody = JSON.parse(String(init?.body || '{}'));
      expect(rpcBody.p_duration_seconds).toBe(95);
      expect(rpcBody.p_player_updates).toHaveLength(2);
      expect(rpcBody.p_player_updates.map((u: any) => u.player_id)).toEqual([hostId, guestId]);
    });
  });

  describe('SignalingServer START_MATCH_TOKEN & REPORT_MATCH_PROGRESSION enforcement', () => {
    it('blocks the unauthenticated canary progression exploit without calling grant_match_progression', async () => {
      const server = await startTestServer();
      cleanups.push(server.close);

      const grantSpy = vi.spyOn(authService, 'grantMatchProgression');
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const attacker = await connectClient(server.url);
      cleanups.push(() => attacker.ws.terminate());

      attacker.ws.send(
        JSON.stringify({ type: 'CREATE_ROOM', name: 'CanaryProgressionRoom', roomType: 'casual' })
      );
      const created = await attacker.waitFor((m) => m.type === 'ROOM_CREATED');

      attacker.ws.send(
        JSON.stringify({
          type: 'START_MATCH_TOKEN',
          roomId: created.roomId,
          participantUserIds: []
        })
      );
      const denied = await attacker.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'MATCH_TOKEN_DENIED'
      );
      expect(denied.code).toBe('MATCH_TOKEN_DENIED');

      // Even if attacker tries REPORT_MATCH_PROGRESSION with a bogus token, it is rejected
      attacker.ws.send(
        JSON.stringify({
          type: 'REPORT_MATCH_PROGRESSION',
          roomId: created.roomId,
          matchToken: 'forged.token',
          isPracticeMode: false,
          durationSeconds: 120,
          participants: [
            {
              playerId: '00000000-0000-0000-0000-000000000001',
              won: true,
              draw: false,
              goals: 5,
              assists: 3,
              saves: 4,
              isMvp: true
            },
            {
              playerId: '00000000-0000-0000-0000-000000000002',
              won: false,
              draw: false,
              goals: 0,
              assists: 0,
              saves: 0,
              isMvp: false
            }
          ]
        })
      );
      const reportRes = await attacker.waitFor((m) => m.type === 'MATCH_PROGRESSION_RESULT');
      expect(reportRes.success).toBe(false);
      expect(grantSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects START_MATCH_TOKEN when fewer than 2 verified users are in the room (including spoofed guest userId)', async () => {
      const server = await startTestServer();
      cleanups.push(server.close);

      const hostId = 'aaaa1111-1111-1111-1111-111111111111';
      vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
        if (token === 'valid-host-jwt-token') return makeVerifiedProfile(hostId, 'AuthHost');
        return null;
      });

      const host = await connectClient(server.url);
      const fakeGuest = await connectClient(server.url);
      cleanups.push(() => host.ws.terminate());
      cleanups.push(() => fakeGuest.ws.terminate());

      host.ws.send(
        JSON.stringify({
          type: 'CREATE_ROOM',
          name: 'AuthHostRoom',
          roomType: 'casual',
          accessToken: 'valid-host-jwt-token'
        })
      );
      const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');

      // Unauthenticated guest tries to spoof a userId without accessToken
      fakeGuest.ws.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          roomId: created.roomId,
          nickname: 'SpoofedGuest',
          userId: 'bbbb2222-2222-2222-2222-222222222222'
        })
      );
      await fakeGuest.waitFor((m) => m.type === 'ROOM_JOINED');

      host.ws.send(
        JSON.stringify({
          type: 'START_MATCH_TOKEN',
          roomId: created.roomId,
          accessToken: 'valid-host-jwt-token',
          participantUserIds: [hostId, 'bbbb2222-2222-2222-2222-222222222222']
        })
      );
      const denied = await host.waitFor(
        (m) => m.type === 'ERROR' && m.code === 'MATCH_TOKEN_DENIED'
      );
      expect(denied.code).toBe('MATCH_TOKEN_DENIED');
    });

    it('binds token to verified room occupants, blocks immediate (<60s) and forged-roster reports, and allows valid reports even after guest disconnects', async () => {
      const server = await startTestServer();
      cleanups.push(server.close);

      const hostId = 'cccc1111-1111-1111-1111-111111111111';
      const guestId = 'dddd2222-2222-2222-2222-222222222222';
      const outsiderId = 'eeee3333-3333-3333-3333-333333333333';

      vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
        if (token === 'valid-host-jwt-token') return makeVerifiedProfile(hostId, 'HostPlayer');
        if (token === 'valid-guest-jwt-token') return makeVerifiedProfile(guestId, 'GuestPlayer');
        return null;
      });

      const rpcSpy = vi.spyOn(authService as any, 'callRpc').mockResolvedValue({
        success: true,
        players: [{ player_id: hostId }, { player_id: guestId }]
      });

      // Ensure serviceRoleKey is set on singleton for the final legitimate call
      const origSingletonKey = (authService as any).serviceRoleKey;
      (authService as any).serviceRoleKey = 'test-service-role-key';
      cleanups.push(() => {
        (authService as any).serviceRoleKey = origSingletonKey;
      });

      const host = await connectClient(server.url);
      const guest = await connectClient(server.url);
      cleanups.push(() => host.ws.terminate());
      cleanups.push(() => guest.ws.terminate());

      host.ws.send(
        JSON.stringify({
          type: 'CREATE_ROOM',
          name: 'LegitCasualRoom',
          roomType: 'casual',
          accessToken: 'valid-host-jwt-token'
        })
      );
      const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');

      guest.ws.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          roomId: created.roomId,
          accessToken: 'valid-guest-jwt-token'
        })
      );
      await guest.waitFor((m) => m.type === 'ROOM_JOINED');

      const baseNow = Date.now();
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseNow);

      // 1. Start match token — client attempts to inject outsiderId, server must ignore it
      host.ws.send(
        JSON.stringify({
          type: 'START_MATCH_TOKEN',
          roomId: created.roomId,
          accessToken: 'valid-host-jwt-token',
          participantUserIds: [hostId, outsiderId]
        })
      );
      const tokenMsg1 = await host.waitFor((m) => m.type === 'MATCH_TOKEN');
      const verifiedClaims = authService.verifyMatchToken(tokenMsg1.matchToken);
      expect(verifiedClaims?.participantUserIds.sort()).toEqual([hostId, guestId].sort());

      // Immediate REPORT_MATCH_PROGRESSION under 60s wall-clock time must fail without calling RPC
      host.ws.send(
        JSON.stringify({
          type: 'REPORT_MATCH_PROGRESSION',
          roomId: created.roomId,
          matchToken: tokenMsg1.matchToken,
          isPracticeMode: false,
          durationSeconds: 120,
          participants: [
            {
              playerId: hostId,
              won: true,
              draw: false,
              goals: 2,
              assists: 0,
              saves: 0,
              isMvp: true
            },
            {
              playerId: guestId,
              won: false,
              draw: false,
              goals: 0,
              assists: 0,
              saves: 0,
              isMvp: false
            }
          ]
        })
      );
      const fastRes = await host.waitFor((m) => m.type === 'MATCH_PROGRESSION_RESULT');
      expect(fastRes.success).toBe(false);
      expect(rpcSpy).not.toHaveBeenCalled();

      // 2. Start a second token, advance wall-clock >= 60s, and try to report outsiderId -> rejected without calling RPC
      host.messages.length = 0;
      host.ws.send(
        JSON.stringify({
          type: 'START_MATCH_TOKEN',
          roomId: created.roomId,
          accessToken: 'valid-host-jwt-token'
        })
      );
      const tokenMsg2 = await host.waitFor((m) => m.type === 'MATCH_TOKEN');
      nowSpy.mockReturnValue(baseNow + 75_000);

      host.ws.send(
        JSON.stringify({
          type: 'REPORT_MATCH_PROGRESSION',
          roomId: created.roomId,
          matchToken: tokenMsg2.matchToken,
          isPracticeMode: false,
          durationSeconds: 75,
          participants: [
            {
              playerId: hostId,
              won: true,
              draw: false,
              goals: 2,
              assists: 0,
              saves: 0,
              isMvp: true
            },
            {
              playerId: outsiderId,
              won: false,
              draw: false,
              goals: 0,
              assists: 0,
              saves: 0,
              isMvp: false
            }
          ]
        })
      );
      const outsiderRes = await host.waitFor((m) => m.type === 'MATCH_PROGRESSION_RESULT');
      expect(outsiderRes.success).toBe(false);
      expect(rpcSpy).not.toHaveBeenCalled();

      // 3. Start a third token, disconnect guest mid-match, advance 80s, and submit valid report -> succeeds!
      host.messages.length = 0;
      nowSpy.mockReturnValue(baseNow + 100_000);
      host.ws.send(
        JSON.stringify({
          type: 'START_MATCH_TOKEN',
          roomId: created.roomId,
          accessToken: 'valid-host-jwt-token'
        })
      );
      const tokenMsg3 = await host.waitFor((m) => m.type === 'MATCH_TOKEN');

      // Guest disconnects mid-match
      guest.ws.close();
      await new Promise((r) => setTimeout(r, 50));

      nowSpy.mockReturnValue(baseNow + 180_000);
      host.ws.send(
        JSON.stringify({
          type: 'REPORT_MATCH_PROGRESSION',
          roomId: created.roomId,
          matchToken: tokenMsg3.matchToken,
          isPracticeMode: false,
          durationSeconds: 300,
          participants: [
            {
              playerId: hostId,
              won: true,
              draw: false,
              goals: 3,
              assists: 1,
              saves: 1,
              isMvp: true
            },
            {
              playerId: guestId,
              won: false,
              draw: false,
              goals: 1,
              assists: 0,
              saves: 2,
              isMvp: false
            }
          ]
        })
      );
      const okRes = await host.waitFor((m) => m.type === 'MATCH_PROGRESSION_RESULT');
      expect(okRes.success).toBe(true);
      expect(rpcSpy).toHaveBeenCalledTimes(1);
      expect(rpcSpy).toHaveBeenCalledWith(
        'grant_match_progression',
        expect.objectContaining({
          p_match_token: tokenMsg3.matchToken,
          p_mode: 'casual',
          p_duration_seconds: 80
        }),
        undefined,
        true
      );
    });
  });
});
