import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AuthService,
  MATCH_TOKEN_MAX_AGE_MS,
  authService,
  calculateEloDelta,
  type UserProfileRecord
} from '../src/auth/AuthService.js';
import { setupSignalingServer } from '../src/signalingServer.js';

const LEGACY_HARDCODED_FALLBACK_SECRET = 'legacyx_go_ranked_match_token_hmac_v1';

interface TestClient {
  ws: WebSocket;
  messages: any[];
  waitFor: (predicate: (m: any) => boolean, timeoutMs?: number) => Promise<any>;
}

async function createEphemeralSignaling() {
  const httpServer = createServer();
  const wss = new WebSocketServer({ server: httpServer });
  setupSignalingServer(wss);

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    url: `ws://127.0.0.1:${port}`,
    close: async () => {
      for (const client of wss.clients) {
        try {
          client.terminate();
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
  const waiters: Array<{ predicate: (m: any) => boolean; resolve: (m: any) => void }> = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    messages.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i]!.predicate(msg)) {
        const w = waiters.splice(i, 1)[0]!;
        w.resolve(msg);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  const waitFor = (predicate: (m: any) => boolean, timeoutMs = 3000) => {
    const existing = messages.find(predicate);
    if (existing) {
      const idx = messages.indexOf(existing);
      if (idx >= 0) messages.splice(idx, 1);
      return Promise.resolve(existing);
    }
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Timeout waiting for WS message')),
        timeoutMs
      );
      waiters.push({
        predicate,
        resolve: (m) => {
          clearTimeout(timer);
          const idx = messages.indexOf(m);
          if (idx >= 0) messages.splice(idx, 1);
          resolve(m);
        }
      });
    });
  };

  await waitFor((m) => m.type === 'WELCOME');
  return { ws, messages, waitFor };
}

function makeProfile(
  overrides: Partial<UserProfileRecord> & { id: string; username: string }
): UserProfileRecord {
  return {
    id: overrides.id,
    username: overrides.username,
    displayName: overrides.username,
    email: `${overrides.username.toLowerCase()}@legacyx.gg`,
    role: overrides.role ?? 'jugador',
    isVerified: overrides.isVerified ?? true,
    nameChanged: false,
    elo: overrides.elo ?? 1000,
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

describe('Ranked Match Integrity: HMAC Secret, Token TTL, Verified Room Membership & Server ELO', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  const origNodeEnv = process.env.NODE_ENV;
  const origMatchTokenSecret = process.env.MATCH_TOKEN_SECRET;

  afterEach(async () => {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;

    if (origMatchTokenSecret === undefined) delete process.env.MATCH_TOKEN_SECRET;
    else process.env.MATCH_TOKEN_SECRET = origMatchTokenSecret;

    vi.restoreAllMocks();
    vi.useRealTimers();

    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('never uses the legacy hardcoded fallback secret and throws in production when MATCH_TOKEN_SECRET is unset', () => {
    delete process.env.MATCH_TOKEN_SECRET;
    process.env.NODE_ENV = 'development';

    const devSvc = new AuthService();
    const token = devSvc.issueMatchToken({
      roomId: 'RANK01',
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      participantUserIds: ['host-1', 'guest-1']
    });

    const [encoded, sig] = token.split('.');
    expect(encoded).toBeTruthy();
    expect(sig).toBeTruthy();

    const legacySig = createHmac('sha256', LEGACY_HARDCODED_FALLBACK_SECRET)
      .update(encoded!)
      .digest('base64url');
    expect(sig).not.toBe(legacySig);
    expect(devSvc.verifyMatchToken(token)).not.toBeNull();

    // Production must fail closed if MATCH_TOKEN_SECRET is missing
    process.env.NODE_ENV = 'production';
    delete process.env.MATCH_TOKEN_SECRET;
    expect(() => new AuthService()).toThrow(/MATCH_TOKEN_SECRET/);
  });

  it('rejects expired (> 3h) and future-dated match tokens in verifyMatchToken', () => {
    process.env.MATCH_TOKEN_SECRET = 'test-secret-ttl-check';
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-28T12:00:00Z').getTime();
    vi.setSystemTime(baseTime);

    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK_TTL',
      hostUserId: 'host-ttl',
      stadiumId: 'mediano',
      participantUserIds: ['host-ttl', 'opp-ttl']
    });

    // Valid immediately and just before expiration
    expect(svc.verifyMatchToken(token)).not.toBeNull();
    vi.setSystemTime(baseTime + MATCH_TOKEN_MAX_AGE_MS - 1000);
    expect(svc.verifyMatchToken(token)).not.toBeNull();

    // Rejected once past MAX_AGE_MS
    vi.setSystemTime(baseTime + MATCH_TOKEN_MAX_AGE_MS + 1);
    expect(svc.verifyMatchToken(token)).toBeNull();

    // Rejected if future-dated (signed with valid secret but issuedAt in the future)
    vi.setSystemTime(baseTime);
    const futurePayload = {
      roomId: 'RANK_TTL',
      hostUserId: 'host-ttl',
      stadiumId: 'mediano',
      participantUserIds: ['host-ttl', 'opp-ttl'],
      issuedAt: baseTime + 60_000,
      nonce: '123456'
    };
    const encodedFuture = Buffer.from(JSON.stringify(futurePayload), 'utf8').toString('base64url');
    const futureSig = createHmac('sha256', 'test-secret-ttl-check')
      .update(encodedFuture)
      .digest('base64url');
    expect(svc.verifyMatchToken(`${encodedFuture}.${futureSig}`)).toBeNull();
  });

  it('rejects non-member participants in AuthService.reportRankedMatch without calling Supabase', async () => {
    process.env.MATCH_TOKEN_SECRET = 'test-secret-members';
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK_MEM',
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      participantUserIds: ['host-1', 'real-opponent']
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 2,
      blueScore: 0,
      winner: 'red',
      status: 'COMPLETED',
      participants: [
        { userId: 'host-1', team: 'red', elo: 0, goals: 2, assists: 0, saves: 0, isMvp: true },
        {
          userId: 'victim-not-in-match',
          team: 'blue',
          elo: 10000,
          goals: 0,
          assists: 0,
          saves: 0,
          isMvp: false
        }
      ]
    });

    expect(res.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('computes ELO deltas exclusively from Supabase player_rankings (defaulting missing rows to 1000) and ignores client p.elo', async () => {
    process.env.MATCH_TOKEN_SECRET = 'test-secret-elo';
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK_ELO',
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      participantUserIds: ['host-1', 'new-player']
    });

    let capturedRpcBody: any = null;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/rest/v1/player_rankings')) {
        // host-1 has authoritative ELO 1400; new-player has no row (must default to 1000)
        return new Response(JSON.stringify([{ player_id: 'host-1', elo: 1400 }]), { status: 200 });
      }
      if (url.includes('/rest/v1/rpc/report_ranked_match')) {
        capturedRpcBody = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ success: true, status: 'COMPLETED' }), {
          status: 200
        });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });

    // Client tries to forge ELOs: host claims 0, opponent claims 10000
    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      durationSeconds: 240,
      redScore: 3,
      blueScore: 1,
      winner: 'red',
      status: 'COMPLETED',
      participants: [
        { userId: 'host-1', team: 'red', elo: 0, goals: 3, assists: 0, saves: 1, isMvp: true },
        {
          userId: 'new-player',
          team: 'blue',
          elo: 10000,
          goals: 1,
          assists: 0,
          saves: 2,
          isMvp: false
        }
      ]
    });

    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(capturedRpcBody).toBeTruthy();

    const hostUpdate = capturedRpcBody.p_player_updates.find((u: any) => u.player_id === 'host-1');
    const newPlayerUpdate = capturedRpcBody.p_player_updates.find(
      (u: any) => u.player_id === 'new-player'
    );

    // Authoritative: 1400 vs 1000 (host win => +3, new-player loss => -3), NOT forged 0 vs 10000 (+32 / -32)
    expect(hostUpdate.elo_delta).toBe(calculateEloDelta(1400, 1000, 'win'));
    expect(newPlayerUpdate.elo_delta).toBe(calculateEloDelta(1000, 1400, 'loss'));
    expect(hostUpdate.elo_delta).not.toBe(calculateEloDelta(0, 10000, 'win'));
  });

  it('fails closed if Supabase player_rankings lookup fails', async () => {
    process.env.MATCH_TOKEN_SECRET = 'test-secret-elo-fail';
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK_ERR',
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      participantUserIds: ['host-1', 'opp-1']
    });

    let rpcCalled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/player_rankings')) {
        return new Response('Internal Server Error', { status: 500 });
      }
      if (url.includes('/rest/v1/rpc/report_ranked_match')) {
        rpcCalled = true;
      }
      return new Response('{}', { status: 404 });
    });

    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 1,
      blueScore: 0,
      winner: 'red',
      status: 'COMPLETED',
      participants: [
        { userId: 'host-1', team: 'red', goals: 1, assists: 0, saves: 0, isMvp: true },
        { userId: 'opp-1', team: 'blue', goals: 0, assists: 0, saves: 0, isMvp: false }
      ]
    });

    expect(res.success).toBe(false);
    expect(rpcCalled).toBe(false);
  });

  it('rejects WebSocket spoofed participantUserIds and non-member RANKED_MATCH_REPORT with forged ELOs', async () => {
    const server = await createEphemeralSignaling();
    cleanups.push(() => server.close());

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'canary-host-token') {
        return makeProfile({
          id: 'canary-host-user',
          username: 'CanaryHost',
          role: 'representante'
        });
      }
      return null;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const host = await connectClient(server.url);
    cleanups.push(() => host.ws.close());

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Canary Ranked',
        stadiumId: 'mediano',
        maxPlayers: 4,
        roomType: 'ranked',
        accessToken: 'canary-host-token'
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');

    // 1. Start ranked match attempting to inject a non-member opponent in participantUserIds
    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_START',
        roomId: created.roomId,
        stadiumId: 'mediano',
        accessToken: 'canary-host-token',
        participantUserIds: ['canary-host-user', 'canary-expected-opponent']
      })
    );
    const started = await host.waitFor((m) => m.type === 'RANKED_MATCH_TOKEN');
    const matchToken = String(started.matchToken);
    const [encoded, sig] = matchToken.split('.');

    // Token must NOT be signed with the legacy hardcoded fallback secret
    const legacySig = createHmac('sha256', LEGACY_HARDCODED_FALLBACK_SECRET)
      .update(encoded!)
      .digest('base64url');
    expect(sig).not.toBe(legacySig);

    // Decoded payload must only contain actual verified room members (canary-host-user), NOT spoofed client IDs
    const decoded = JSON.parse(Buffer.from(encoded!, 'base64url').toString('utf8'));
    expect(decoded.participantUserIds).toEqual(['canary-host-user']);

    // 2. Submit report with a non-member userId and forged ELOs (0 vs 10000)
    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_REPORT',
        roomId: created.roomId,
        matchToken,
        stadiumId: 'mediano',
        accessToken: 'canary-host-token',
        durationSeconds: 120,
        redScore: 1,
        blueScore: 0,
        winner: 'red',
        status: 'COMPLETED',
        participants: [
          {
            userId: 'canary-host-user',
            team: 'red',
            elo: 0,
            goals: 1,
            assists: 0,
            saves: 0,
            isMvp: true
          },
          {
            userId: 'canary-victim-not-in-room',
            team: 'blue',
            elo: 10000,
            goals: 0,
            assists: 0,
            saves: 0,
            isMvp: false
          }
        ]
      })
    );
    const reportResult = await host.waitFor((m) => m.type === 'RANKED_MATCH_RESULT');
    expect(reportResult.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('retains verified guests who disconnect shortly before match end so legitimate ranked reports still succeed', async () => {
    const server = await createEphemeralSignaling();
    cleanups.push(() => server.close());

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'host-token-legit') {
        return makeProfile({
          id: 'host-legit',
          username: 'LegitHost',
          role: 'representante',
          elo: 1200
        });
      }
      if (token === 'guest-token-legit') {
        return makeProfile({
          id: 'guest-legit',
          username: 'LegitGuest',
          role: 'jugador',
          elo: 1100
        });
      }
      return null;
    });

    let capturedRpcBody: any = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/rest/v1/player_rankings')) {
        return new Response(
          JSON.stringify([
            { player_id: 'host-legit', elo: 1200 },
            { player_id: 'guest-legit', elo: 1100 }
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/rest/v1/rpc/report_ranked_match')) {
        capturedRpcBody = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ success: true, status: 'COMPLETED' }), {
          status: 200
        });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    const host = await connectClient(server.url);
    cleanups.push(() => host.ws.close());
    const guest = await connectClient(server.url);
    cleanups.push(() => {
      try {
        guest.ws.close();
      } catch {}
    });

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Legit Ranked Room',
        stadiumId: 'mediano',
        maxPlayers: 4,
        roomType: 'ranked',
        accessToken: 'host-token-legit'
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');

    guest.ws.send(
      JSON.stringify({
        type: 'ROOM_JOIN',
        roomId: created.roomId,
        accessToken: 'guest-token-legit'
      })
    );
    await guest.waitFor((m) => m.type === 'ROOM_JOINED');

    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_START',
        roomId: created.roomId,
        stadiumId: 'mediano',
        accessToken: 'host-token-legit'
      })
    );
    const started = await host.waitFor((m) => m.type === 'RANKED_MATCH_TOKEN');

    // Guest disconnects shortly before match end
    guest.ws.close();
    await host.waitFor((m) => m.type === 'PEER_LEFT');

    // Host reports the completed match with both verified participants (even with forged client ELOs)
    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_REPORT',
        roomId: created.roomId,
        matchToken: started.matchToken,
        stadiumId: 'mediano',
        accessToken: 'host-token-legit',
        durationSeconds: 180,
        redScore: 2,
        blueScore: 1,
        winner: 'red',
        status: 'COMPLETED',
        participants: [
          {
            userId: 'host-legit',
            team: 'red',
            elo: 0,
            goals: 2,
            assists: 0,
            saves: 1,
            isMvp: true
          },
          {
            userId: 'guest-legit',
            team: 'blue',
            elo: 9999,
            goals: 1,
            assists: 0,
            saves: 0,
            isMvp: false
          }
        ]
      })
    );

    const res = await host.waitFor((m) => m.type === 'RANKED_MATCH_RESULT');
    expect(res.success).toBe(true);
    expect(capturedRpcBody).toBeTruthy();

    const hostUpdate = capturedRpcBody.p_player_updates.find(
      (u: any) => u.player_id === 'host-legit'
    );
    const guestUpdate = capturedRpcBody.p_player_updates.find(
      (u: any) => u.player_id === 'guest-legit'
    );
    expect(hostUpdate.elo_delta).toBe(calculateEloDelta(1200, 1100, 'win'));
    expect(guestUpdate.elo_delta).toBe(calculateEloDelta(1100, 1200, 'loss'));
  });

  it('removes kicked or banned guests from the ranked match participant allowlist', async () => {
    const server = await createEphemeralSignaling();
    cleanups.push(() => server.close());

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'host-tok-kick') {
        return makeProfile({
          id: 'host-kick',
          username: 'HostKick',
          role: 'representante',
          elo: 1200
        });
      }
      if (token === 'guest-tok-kick') {
        return makeProfile({ id: 'guest-kick', username: 'GuestKick', role: 'jugador', elo: 1100 });
      }
      return null;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const host = await connectClient(server.url);
    const guest = await connectClient(server.url);
    cleanups.push(
      () => host.ws.close(),
      () => guest.ws.close()
    );

    host.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Kick Allowlist Test',
        stadiumId: 'mediano',
        maxPlayers: 4,
        roomType: 'ranked',
        accessToken: 'host-tok-kick'
      })
    );
    const created = await host.waitFor((m) => m.type === 'ROOM_CREATED');

    guest.ws.send(
      JSON.stringify({
        type: 'ROOM_JOIN',
        roomId: created.roomId,
        accessToken: 'guest-tok-kick'
      })
    );
    const guestJoined = await host.waitFor((m) => m.type === 'PEER_JOINED');

    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_START',
        roomId: created.roomId,
        stadiumId: 'mediano',
        accessToken: 'host-tok-kick'
      })
    );
    const started = await host.waitFor((m) => m.type === 'RANKED_MATCH_TOKEN');

    host.ws.send(
      JSON.stringify({
        type: 'ROOM_MODERATION_ACTION',
        roomId: created.roomId,
        action: 'kick',
        targetPeerId: guestJoined.peerId,
        targetUserId: 'guest-kick'
      })
    );
    await guest.waitFor((m) => m.type === 'ROOM_MODERATION_NOTICE');

    host.ws.send(
      JSON.stringify({
        type: 'RANKED_MATCH_REPORT',
        roomId: created.roomId,
        matchToken: started.matchToken,
        stadiumId: 'mediano',
        accessToken: 'host-tok-kick',
        durationSeconds: 180,
        redScore: 2,
        blueScore: 0,
        winner: 'red',
        status: 'COMPLETED',
        participants: [
          { userId: 'host-kick', team: 'red', goals: 2, assists: 0, saves: 0, isMvp: true },
          { userId: 'guest-kick', team: 'blue', goals: 0, assists: 0, saves: 0, isMvp: false }
        ]
      })
    );
    const reportRes = await host.waitFor((m) => m.type === 'RANKED_MATCH_RESULT');
    expect(reportRes.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
