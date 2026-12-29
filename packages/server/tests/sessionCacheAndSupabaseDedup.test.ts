import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService, authService } from '../src/auth/AuthService.js';
import { setupSignalingServer } from '../src/signalingServer.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

function makeProfileRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    username: 'StrikerPro',
    display_name: 'StrikerPro',
    email: 'striker@example.com',
    role: 'jugador',
    is_verified: true,
    name_changed: false,
    avatar_url: 'https://cdn.example.com/avatar1.png',
    avatar_preset_id: 'preset_neon_07',
    avatar_updated_at: '2026-12-01T00:00:00Z',
    xp: 4500,
    level: 14,
    prestige: 2,
    coins: 900,
    equipped_frame_id: 'frame_gold_cyber',
    equipped_tag_id: 'tag_mvp_s1',
    equipped_turbo_id: 'turbo_plasma',
    equipped_magnus_id: 'magnus_gold',
    equipped_explosion_id: 'explosion_nova',
    equipped_ball_id: 'ball_neon',
    equipped_pitch_id: 'pitch_cyber_default',
    allow_dm_from: 'friends',
    local_kit: null,
    visitor_kit: null,
    ...overrides
  };
}

async function startWsTestServer() {
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as any).port as number;
  const wss = new WebSocketServer({ server: httpServer });
  const signaling = setupSignalingServer(wss);

  return {
    port,
    signaling,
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

async function connectWsClient(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const messages: any[] = [];
  await new Promise<void>((resolve, reject) => {
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString());
      messages.push(parsed);
      if (parsed.type === 'WELCOME') resolve();
    });
  });
  return { ws, messages };
}

describe('Bounded Session Cache, In-Flight Deduplication & Supabase Query Optimizations', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    authService.clearCaches();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('caches verified sessions by SHA-256 key, coalesces concurrent verifySession calls, and preserves full UserProfileRecord', async () => {
    const svc = new AuthService();
    const token = makeFakeJwt({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) + 300
    });

    const urls: string[] = [];
    let releaseAuthUser!: () => void;
    const authUserGate = new Promise<void>((resolve) => {
      releaseAuthUser = resolve;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/auth/v1/user')) {
        await authUserGate;
        return jsonResponse({ id: 'user-1' });
      }
      if (url.includes('/rest/v1/profiles?')) {
        return jsonResponse([makeProfileRow()]);
      }
      if (url.includes('/rest/v1/player_rankings?')) {
        return jsonResponse([
          {
            elo: 1450,
            matches_played: 25,
            wins: 18,
            losses: 5,
            draws: 2,
            goals: 40,
            assists: 15,
            saves: 9,
            mvp_count: 6
          }
        ]);
      }
      return jsonResponse([], 404);
    });

    // Fire 5 concurrent verifySession calls for the same token
    const concurrentPromises = Array.from({ length: 5 }, () => svc.verifySession(token));
    releaseAuthUser();
    const results = await Promise.all(concurrentPromises);

    // All 5 coalesce into 1 upstream sequence (3 fetches: user + parallel profiles & rankings)
    expect(urls.filter((u) => u.includes('/auth/v1/user'))).toHaveLength(1);
    expect(urls.filter((u) => u.includes('/rest/v1/profiles'))).toHaveLength(1);
    expect(urls.filter((u) => u.includes('/rest/v1/player_rankings'))).toHaveLength(1);

    for (const prof of results) {
      expect(prof).toMatchObject({
        id: 'user-1',
        username: 'StrikerPro',
        role: 'jugador',
        isVerified: true,
        level: 14,
        prestige: 2,
        avatarUrl: 'https://cdn.example.com/avatar1.png',
        avatarPresetId: 'preset_neon_07',
        equippedFrameId: 'frame_gold_cyber',
        equippedTagId: 'tag_mvp_s1',
        elo: 1450
      });
    }

    // Raw token must NOT appear as a cache key; SHA-256 hex digest must be used
    const internalCache = (svc as any).sessionCache as Map<string, unknown>;
    expect(internalCache.has(token)).toBe(false);
    const expectedHash = createHash('sha256').update(token).digest('hex');
    expect(internalCache.has(expectedHash)).toBe(true);

    // Repeated calls within TTL execute 0 additional fetch calls
    const beforeCount = urls.length;
    const cached1 = await svc.verifySession(token);
    const cached2 = await svc.verifySession(token);
    expect(urls.length).toBe(beforeCount);
    expect(cached1?.equippedFrameId).toBe('frame_gold_cyber');
    expect(cached2?.equippedTagId).toBe('tag_mvp_s1');
  });

  it('never caches failed, expired-JWT, or unverified sessions and enforces JWT exp cap & TTL expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T12:00:00Z'));

    const svc = new AuthService();
    const unverifiedToken = 'tok-unverified-123';
    const invalidToken = 'tok-invalid-401';
    const shortExpToken = makeFakeJwt({
      sub: 'user-short',
      exp: Math.floor(Date.now() / 1000) + 5 // expires in 5 seconds (< 45s default TTL)
    });

    let authCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = ((init?.headers ?? {}) as Record<string, string>).Authorization || '';
      if (url.includes('/auth/v1/user')) {
        authCalls++;
        if (auth === `Bearer ${invalidToken}`) return jsonResponse({ error: 'invalid' }, 401);
        if (auth === `Bearer ${unverifiedToken}`) return jsonResponse({ id: 'user-unverified' });
        if (auth === `Bearer ${shortExpToken}`) return jsonResponse({ id: 'user-short' });
      }
      if (url.includes('/rest/v1/profiles?')) {
        if (url.includes('user-unverified')) {
          return jsonResponse([makeProfileRow({ id: 'user-unverified', is_verified: false })]);
        }
        return jsonResponse([makeProfileRow({ id: 'user-short', is_verified: true })]);
      }
      if (url.includes('/rest/v1/player_rankings?')) {
        return jsonResponse([]);
      }
      return jsonResponse([], 404);
    });

    // Invalid token -> null, never cached
    expect(await svc.verifySession(invalidToken)).toBeNull();
    expect(await svc.verifySession(invalidToken)).toBeNull();
    expect(authCalls).toBe(2);

    // Unverified user -> null, never cached
    expect(await svc.verifySession(unverifiedToken)).toBeNull();
    expect(await svc.verifySession(unverifiedToken)).toBeNull();
    expect(authCalls).toBe(4);

    // Short JWT exp (5s): cached at t+3s, expired at t+6s
    const p1 = await svc.verifySession(shortExpToken);
    expect(p1?.id).toBe('user-short');
    expect(authCalls).toBe(5);

    vi.advanceTimersByTime(3_000);
    const p2 = await svc.verifySession(shortExpToken);
    expect(p2?.id).toBe('user-short');
    expect(authCalls).toBe(5);

    vi.advanceTimersByTime(3_000); // now t+6s > exp
    const p3 = await svc.verifySession(shortExpToken);
    expect(p3?.id).toBe('user-short');
    expect(authCalls).toBe(6);
  });

  it('seeds the session cache in login so subsequent verifySession makes 0 upstream requests', async () => {
    const svc = new AuthService();
    const loginToken = makeFakeJwt({ sub: 'user-login', exp: Math.floor(Date.now() / 1000) + 300 });
    const urls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
        return jsonResponse({
          found: true,
          id: 'user-login',
          username: 'StrikerPro',
          email: 'striker@example.com',
          is_verified: true
        });
      }
      if (url.includes('/auth/v1/token')) {
        return jsonResponse({
          access_token: loginToken,
          refresh_token: 'ref-1',
          user: { id: 'user-login' }
        });
      }
      if (url.includes('/rest/v1/profiles?')) {
        return jsonResponse([makeProfileRow({ id: 'user-login' })]);
      }
      if (url.includes('/rest/v1/player_rankings?')) {
        return jsonResponse([{ elo: 1200 }]);
      }
      return jsonResponse([], 404);
    });

    const loginRes = await svc.login({ identifier: 'StrikerPro', password: 'password123' });
    expect(loginRes.success).toBe(true);
    const callsAfterLogin = urls.length;

    const verified = await svc.verifySession(loginToken);
    expect(verified?.id).toBe('user-login');
    expect(verified?.equippedFrameId).toBe('frame_gold_cyber');
    expect(urls.length).toBe(callsAfterLogin);
  });

  it('fetchFullProfile runs profiles and player_rankings concurrently and preserves HTTP 400 baseSelect fallback', async () => {
    const svc = new AuthService();

    let profilesStarted = false;
    let rankingsStarted = false;
    let bothInFlightSimultaneously = false;
    let releaseProfiles!: () => void;
    let releaseRankings!: () => void;
    const profilesGate = new Promise<void>((r) => {
      releaseProfiles = r;
    });
    const rankingsGate = new Promise<void>((r) => {
      releaseRankings = r;
    });

    const profileUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/profiles?')) {
        profileUrls.push(url);
        if (!url.includes('avatar_url')) {
          // baseSelect fallback
          return jsonResponse([
            {
              id: 'user-400',
              username: 'LegacyUser',
              display_name: 'LegacyUser',
              email: 'legacy@example.com',
              role: 'jugador',
              is_verified: true,
              name_changed: false
            }
          ]);
        }
        profilesStarted = true;
        if (rankingsStarted) bothInFlightSimultaneously = true;
        await profilesGate;
        return jsonResponse({ message: 'column does not exist' }, 400);
      }
      if (url.includes('/rest/v1/player_rankings?')) {
        rankingsStarted = true;
        if (profilesStarted) bothInFlightSimultaneously = true;
        await rankingsGate;
        return jsonResponse([{ elo: 1325, wins: 7 }]);
      }
      return jsonResponse([], 404);
    });

    const promise = svc.fetchFullProfile('user-400', 'tok-400');
    await vi.waitFor(() => {
      expect(profilesStarted).toBe(true);
      expect(rankingsStarted).toBe(true);
    });
    expect(bothInFlightSimultaneously).toBe(true);

    releaseProfiles();
    releaseRankings();

    const prof = await promise;
    expect(prof).not.toBeNull();
    expect(prof?.username).toBe('LegacyUser');
    expect(prof?.elo).toBe(1325);
    expect(prof?.wins).toBe(7);
    expect(profileUrls).toHaveLength(2);
  });

  it('getLeaderboard with playerId runs leaderboard and personal rank summary RPCs concurrently', async () => {
    const svc = new AuthService();

    let lbStarted = false;
    let summaryStarted = false;
    let bothInFlightSimultaneously = false;
    let releaseLb!: () => void;
    let releaseSummary!: () => void;
    const lbGate = new Promise<void>((r) => {
      releaseLb = r;
    });
    const summaryGate = new Promise<void>((r) => {
      releaseSummary = r;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/rpc/get_leaderboard_v3')) {
        lbStarted = true;
        if (summaryStarted) bothInFlightSimultaneously = true;
        await lbGate;
        return jsonResponse([
          {
            position: 1,
            player_id: 'p1',
            username: 'Top1',
            metric_value: 1800,
            elo: 1800,
            season_id: 's1',
            season_name: 'S1'
          }
        ]);
      }
      if (url.includes('/rest/v1/rpc/get_player_rank_summary_v3')) {
        summaryStarted = true;
        if (lbStarted) bothInFlightSimultaneously = true;
        await summaryGate;
        return jsonResponse([
          {
            position: 12,
            player_id: 'p2',
            username: 'Me',
            metric_value: 1400,
            elo: 1400,
            season_id: 's1',
            season_name: 'S1'
          }
        ]);
      }
      return jsonResponse([], 404);
    });

    const promise = svc.getLeaderboard('elo', 50, 'p2', 'season', 's1');
    await vi.waitFor(() => {
      expect(lbStarted).toBe(true);
      expect(summaryStarted).toBe(true);
    });
    expect(bothInFlightSimultaneously).toBe(true);

    releaseLb();
    releaseSummary();

    const data = await promise;
    expect(data.entries).toHaveLength(1);
    expect(data.personalRank?.player_id).toBe('p2');
    expect(data.seasonId).toBe('s1');
  });

  it('fetchMyClubState batches 5 pending invite clubs into 1 clubs?id=in.(...) request and runs startup queries in parallel (N+1 regression guard)', async () => {
    const svc = new AuthService();
    const token = 'tok-club-invites-5';
    const urls: string[] = [];

    let invitesStarted = false;
    let membersStarted = false;
    let startupParallel = false;
    let releaseStartup!: () => void;
    const startupGate = new Promise<void>((r) => {
      releaseStartup = r;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: 'user-inv' });
      if (url.includes('/rest/v1/profiles?'))
        return jsonResponse([makeProfileRow({ id: 'user-inv' })]);
      if (url.includes('/rest/v1/player_rankings?')) return jsonResponse([]);
      if (url.includes('/rest/v1/club_invites?')) {
        invitesStarted = true;
        if (membersStarted) startupParallel = true;
        await startupGate;
        return jsonResponse([
          { id: 'inv-1', club_id: 'club-1', created_at: '2026-12-01T00:00:00Z' },
          { id: 'inv-2', club_id: 'club-2', created_at: '2026-12-02T00:00:00Z' },
          { id: 'inv-3', club_id: 'club-3', created_at: '2026-12-03T00:00:00Z' },
          { id: 'inv-4', club_id: 'club-4', created_at: '2026-12-04T00:00:00Z' },
          { id: 'inv-5', club_id: 'club-5', created_at: '2026-12-05T00:00:00Z' }
        ]);
      }
      if (url.includes('/rest/v1/club_members?')) {
        membersStarted = true;
        if (invitesStarted) startupParallel = true;
        await startupGate;
        return jsonResponse([]);
      }
      if (url.includes('/rest/v1/clubs?id=in.(')) {
        return jsonResponse([
          {
            id: 'club-1',
            name: 'Club 1',
            acronym: 'C1',
            crest_id: 'c',
            primary_color: '#fff',
            accent_color: '#000'
          },
          {
            id: 'club-2',
            name: 'Club 2',
            acronym: 'C2',
            crest_id: 'c',
            primary_color: '#fff',
            accent_color: '#000'
          },
          {
            id: 'club-3',
            name: 'Club 3',
            acronym: 'C3',
            crest_id: 'c',
            primary_color: '#fff',
            accent_color: '#000'
          },
          {
            id: 'club-4',
            name: 'Club 4',
            acronym: 'C4',
            crest_id: 'c',
            primary_color: '#fff',
            accent_color: '#000'
          },
          {
            id: 'club-5',
            name: 'Club 5',
            acronym: 'C5',
            crest_id: 'c',
            primary_color: '#fff',
            accent_color: '#000'
          }
        ]);
      }
      return jsonResponse([], 404);
    });

    const promise = svc.fetchMyClubState(token);
    await vi.waitFor(() => {
      expect(invitesStarted).toBe(true);
      expect(membersStarted).toBe(true);
    });
    expect(startupParallel).toBe(true);
    releaseStartup();

    const state = await promise;
    expect(state.success).toBe(true);
    expect(state.club).toBeNull();
    expect(state.invites).toHaveLength(5);
    expect(state.invites.map((i) => i.club?.name)).toEqual([
      'Club 1',
      'Club 2',
      'Club 3',
      'Club 4',
      'Club 5'
    ]);

    // Regression guard: exactly 1 batched clubs?id=in.(...) query, 0 per-invite clubs?id=eq. queries
    const batchedClubCalls = urls.filter((u) => u.includes('/rest/v1/clubs?id=in.('));
    const perInviteClubCalls = urls.filter((u) => u.includes('/rest/v1/clubs?id=eq.'));
    expect(batchedClubCalls).toHaveLength(1);
    expect(perInviteClubCalls).toHaveLength(0);
  });

  it('postClubAnnouncement checks membership via fetchUserClubMembership with 0 club_invites, 0 GET club_announcements, and 0 duplicate verifySession calls', async () => {
    const svc = new AuthService();
    const token = 'tok-captain-ann';
    const calls: Array<{ url: string; method: string }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      calls.push({ url, method });

      if (url.includes('/auth/v1/user')) return jsonResponse({ id: 'cap-1' });
      if (url.includes('/rest/v1/profiles?'))
        return jsonResponse([makeProfileRow({ id: 'cap-1', username: 'CapOne' })]);
      if (url.includes('/rest/v1/player_rankings?')) return jsonResponse([]);
      if (url.includes('/rest/v1/club_members?user_id=eq.cap-1&select=club_id,role&limit=1')) {
        return jsonResponse([{ club_id: 'club-99', role: 'captain' }]);
      }
      if (url.includes('/rest/v1/club_announcements') && method === 'POST') {
        return jsonResponse({}, 201);
      }
      return jsonResponse([], 404);
    });

    const res = await svc.postClubAnnouncement(token, 'Torneo', 'Jugamos hoy a las 9pm');
    expect(res).toEqual({ success: true });

    expect(calls.filter((c) => c.url.includes('/auth/v1/user'))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes('/rest/v1/club_invites'))).toHaveLength(0);
    expect(
      calls.filter((c) => c.url.includes('/rest/v1/club_announcements') && c.method === 'GET')
    ).toHaveLength(0);
    expect(
      calls.filter((c) => c.url.includes('/rest/v1/club_announcements') && c.method === 'POST')
    ).toHaveLength(1);

    // Second announcement on cached auth + cached membership: only 1 POST request total!
    const countBeforeSecond = calls.length;
    const res2 = await svc.postClubAnnouncement(token, 'Recordatorio', 'No falten');
    expect(res2).toEqual({ success: true });
    expect(calls.length - countBeforeSecond).toBe(1);
    expect(calls[calls.length - 1]).toMatchObject({ method: 'POST' });
    expect(calls[calls.length - 1]!.url).toContain('/rest/v1/club_announcements');
  });

  it('CLUB_CHAT_SEND issues 0 calls to fetchFullProfile and fetchMyClubState while preserving sender cosmetic fields on CLUB_CHAT_MSG', async () => {
    const srv = await startWsTestServer();
    cleanups.push(srv.close);

    const token = makeFakeJwt({ sub: 'club-sender-1', exp: Math.floor(Date.now() / 1000) + 300 });
    const urls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      urls.push(`${method} ${url}`);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: 'club-sender-1' });
      if (url.includes('/rest/v1/profiles?')) {
        return jsonResponse([
          makeProfileRow({
            id: 'club-sender-1',
            username: 'ClubStar',
            avatar_url: 'https://cdn.example.com/clubstar.png',
            avatar_preset_id: 'preset_dragon_03',
            equipped_frame_id: 'frame_legend_emerald',
            equipped_tag_id: 'tag_club_founder'
          })
        ]);
      }
      if (url.includes('/rest/v1/player_rankings?')) return jsonResponse([]);
      if (
        url.includes('/rest/v1/club_members?user_id=eq.club-sender-1&select=club_id,role&limit=1')
      ) {
        return jsonResponse([{ club_id: 'club-77', role: 'president' }]);
      }
      if (url.includes('/rest/v1/rpc/post_club_chat_message')) {
        return jsonResponse({ success: true });
      }
      return jsonResponse([]);
    });

    // Warm the session cache first (simulating login/AUTH_SESSION)
    const warmed = await authService.verifySession(token);
    expect(warmed?.id).toBe('club-sender-1');

    const fetchFullProfileSpy = vi.spyOn(authService, 'fetchFullProfile');
    const fetchMyClubStateSpy = vi.spyOn(authService, 'fetchMyClubState');
    const verifySessionSpy = vi.spyOn(authService, 'verifySession');

    const conn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        conn.ws.terminate();
      } catch {}
    });

    const urlsBeforeSend = urls.length;
    conn.ws.send(
      JSON.stringify({
        type: 'CLUB_CHAT_SEND',
        accessToken: token,
        text: 'Hola equipo!'
      })
    );

    await vi.waitFor(() => {
      expect(
        conn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'Hola equipo!'
        )
      ).toBe(true);
    });

    const clubMsg = conn.messages.find((m) => m.type === 'CLUB_CHAT_MSG')?.message;
    expect(clubMsg).toMatchObject({
      clubId: 'club-77',
      senderId: 'club-sender-1',
      senderUsername: 'ClubStar',
      senderRole: 'president',
      senderAvatarUrl: 'https://cdn.example.com/clubstar.png',
      senderAvatarPresetId: 'preset_dragon_03',
      senderFrameId: 'frame_legend_emerald',
      senderTagId: 'tag_club_founder',
      content: 'Hola equipo!'
    });

    // Regression assertions: 0 fetchFullProfile calls, 0 fetchMyClubState calls, 1 verifySession call (0 upstream auth calls)
    expect(fetchFullProfileSpy).toHaveBeenCalledTimes(0);
    expect(fetchMyClubStateSpy).toHaveBeenCalledTimes(0);
    expect(verifySessionSpy).toHaveBeenCalledTimes(1);

    const newUrlsAfterFirstSend = urls.slice(urlsBeforeSend);
    expect(newUrlsAfterFirstSend.filter((u) => u.includes('/auth/v1/user'))).toHaveLength(0);
    expect(newUrlsAfterFirstSend.filter((u) => u.includes('/rest/v1/club_invites'))).toHaveLength(
      0
    );
    expect(newUrlsAfterFirstSend.filter((u) => u.includes('/rest/v1/club_members'))).toHaveLength(
      1
    );

    // Second message hits both session cache and club membership cache -> 0 auth & 0 membership fetches
    const urlsBeforeSecond = urls.length;
    conn.ws.send(
      JSON.stringify({
        type: 'CLUB_CHAT_SEND',
        accessToken: token,
        text: 'Segundo mensaje cacheado!'
      })
    );
    await vi.waitFor(() => {
      expect(
        conn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'Segundo mensaje cacheado!'
        )
      ).toBe(true);
    });
    const newUrlsAfterSecond = urls.slice(urlsBeforeSecond);
    expect(newUrlsAfterSecond.filter((u) => u.includes('/auth/v1/user'))).toHaveLength(0);
    expect(newUrlsAfterSecond.filter((u) => u.includes('/rest/v1/club_members'))).toHaveLength(0);
  });

  it('GLOBAL_CHAT_SEND preserves cosmetic/level fields, negative-caches checkGlobalMute, and enforces newly applied mutes immediately', async () => {
    const srv = await startWsTestServer();
    cleanups.push(srv.close);

    const playerToken = makeFakeJwt({
      sub: 'gc-player-1',
      exp: Math.floor(Date.now() / 1000) + 300
    });
    const modToken = makeFakeJwt({ sub: 'gc-mod-1', exp: Math.floor(Date.now() / 1000) + 300 });

    let muteCheckFetches = 0;
    let isPlayerMutedInDb = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = ((init?.headers ?? {}) as Record<string, string>).Authorization || '';

      if (url.includes('/auth/v1/user')) {
        if (auth === `Bearer ${playerToken}`) return jsonResponse({ id: 'gc-player-1' });
        if (auth === `Bearer ${modToken}`) return jsonResponse({ id: 'gc-mod-1' });
        return jsonResponse({ error: 'invalid' }, 401);
      }
      if (url.includes('/rest/v1/profiles?')) {
        if (url.includes('gc-player-1')) {
          return jsonResponse([
            makeProfileRow({
              id: 'gc-player-1',
              username: 'GlobalPlayer',
              level: 18,
              prestige: 3,
              avatar_url: 'https://cdn.example.com/gp.png',
              avatar_preset_id: 'preset_gold_02',
              equipped_frame_id: 'frame_diamond',
              equipped_tag_id: 'tag_champion'
            })
          ]);
        }
        if (url.includes('gc-mod-1')) {
          return jsonResponse([
            makeProfileRow({ id: 'gc-mod-1', username: 'ModBoss', role: 'superadmin' })
          ]);
        }
        if (url.includes('username=ilike.GlobalPlayer')) {
          return jsonResponse([{ id: 'gc-player-1' }]);
        }
      }
      if (url.includes('/rest/v1/player_rankings?')) return jsonResponse([]);
      if (url.includes('/rest/v1/user_mutes?')) {
        muteCheckFetches++;
        if (isPlayerMutedInDb) {
          return jsonResponse([
            { expires_at: new Date(Date.now() + 600_000).toISOString(), reason: 'spam' }
          ]);
        }
        return jsonResponse([]);
      }
      if (url.includes('/rest/v1/rpc/mute_user_global')) {
        isPlayerMutedInDb = true;
        return jsonResponse({
          success: true,
          user_id: 'gc-player-1',
          expires_at: new Date(Date.now() + 600_000).toISOString()
        });
      }
      if (url.includes('/rest/v1/rpc/post_global_chat_message')) {
        return jsonResponse({ success: true });
      }
      return jsonResponse([]);
    });

    // Negative cache test for checkGlobalMute directly
    expect((await authService.checkGlobalMute('gc-player-1')).muted).toBe(false);
    expect((await authService.checkGlobalMute('gc-player-1')).muted).toBe(false);
    expect(muteCheckFetches).toBe(1);

    const playerConn = await connectWsClient(srv.port);
    const modConn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        playerConn.ws.terminate();
      } catch {}
      try {
        modConn.ws.terminate();
      } catch {}
    });

    // Player sends a global chat message -> receives GLOBAL_CHAT_MSG with all cosmetic & level fields
    playerConn.ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        accessToken: playerToken,
        text: 'Buenas noches gente!'
      })
    );

    await vi.waitFor(() => {
      expect(playerConn.messages.some((m) => m.type === 'GLOBAL_CHAT_MSG')).toBe(true);
    });

    const msg = playerConn.messages.find((m) => m.type === 'GLOBAL_CHAT_MSG')?.message;
    expect(msg).toMatchObject({
      senderId: 'gc-player-1',
      senderUsername: 'GlobalPlayer',
      senderLevel: 18,
      senderPrestige: 3,
      senderAvatarUrl: 'https://cdn.example.com/gp.png',
      senderAvatarPresetId: 'preset_gold_02',
      senderFrameId: 'frame_diamond',
      senderTagId: 'tag_champion',
      content: 'Buenas noches gente!'
    });
    // Still 1 muteCheckFetch because negative cache covered GLOBAL_CHAT_SEND
    expect(muteCheckFetches).toBe(1);

    // Moderator mutes GlobalPlayer via GLOBAL_CHAT_MUTE -> invalidates mute negative cache immediately
    modConn.ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_MUTE',
        accessToken: modToken,
        targetUsername: 'GlobalPlayer',
        minutes: 15,
        reason: 'spam'
      })
    );
    await vi.waitFor(() => {
      expect(
        modConn.messages.some((m) => m.type === 'GLOBAL_CHAT_MUTE_RESULT' && m.success === true)
      ).toBe(true);
    });

    // checkGlobalMute must immediately observe the new mute (negative cache was cleared)
    const dbMuteCheck = await authService.checkGlobalMute('gc-player-1');
    expect(dbMuteCheck.muted).toBe(true);
    expect(muteCheckFetches).toBe(2);

    // Player attempting another GLOBAL_CHAT_SEND is immediately blocked with MUTED
    playerConn.ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        accessToken: playerToken,
        text: 'Otro mensaje bloqueado'
      })
    );
    await vi.waitFor(() => {
      expect(
        playerConn.messages.some((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'MUTED')
      ).toBe(true);
    });
  });

  it('invalidates session and club membership caches on deleteAccount, setUserRole, purchaseCosmetic, and club mutations', async () => {
    const svc = new AuthService();
    const adminToken = makeFakeJwt({ sub: 'admin-1', exp: Math.floor(Date.now() / 1000) + 300 });
    const targetToken = makeFakeJwt({ sub: 'target-1', exp: Math.floor(Date.now() / 1000) + 300 });

    let targetRole: 'jugador' | 'representante' = 'jugador';
    let targetCoins = 500;
    let targetClubRole = 'member';
    let targetInClub = true;
    let authUserFetches = 0;
    let clubMemberFetches = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = ((init?.headers ?? {}) as Record<string, string>).Authorization || '';

      if (url.includes('/auth/v1/user')) {
        authUserFetches++;
        if (auth === `Bearer ${adminToken}`) return jsonResponse({ id: 'admin-1' });
        if (auth === `Bearer ${targetToken}`) return jsonResponse({ id: 'target-1' });
        return jsonResponse({ error: 'invalid' }, 401);
      }
      if (url.includes('/rest/v1/profiles?')) {
        if (url.includes('admin-1')) {
          return jsonResponse([
            makeProfileRow({ id: 'admin-1', username: 'AdminRoot', role: 'superadmin' })
          ]);
        }
        return jsonResponse([
          makeProfileRow({
            id: 'target-1',
            username: 'TargetPlayer',
            role: targetRole,
            coins: targetCoins
          })
        ]);
      }
      if (url.includes('/rest/v1/player_rankings?')) return jsonResponse([]);
      if (url.includes('/rest/v1/rpc/admin_set_user_role')) {
        targetRole = 'representante';
        return jsonResponse({ success: true });
      }
      if (url.includes('/rest/v1/rpc/purchase_cosmetic')) {
        targetCoins = 300;
        return jsonResponse({ success: true, cosmetic_id: 'frame_gold', coins: 300 });
      }
      if (url.includes('/rest/v1/rpc/delete_own_account')) {
        return jsonResponse({ success: true });
      }
      if (url.includes('/rest/v1/club_members?')) {
        clubMemberFetches++;
        return jsonResponse(targetInClub ? [{ club_id: 'club-55', role: targetClubRole }] : []);
      }
      if (url.includes('/rest/v1/rpc/promote_club_member')) {
        targetClubRole = 'captain';
        return jsonResponse({ success: true });
      }
      if (url.includes('/rest/v1/rpc/leave_or_kick_club_member')) {
        targetInClub = false;
        return jsonResponse({ success: true });
      }
      if (
        url.includes('/rest/v1/rpc/create_club') ||
        url.includes('/rest/v1/rpc/respond_club_invite')
      ) {
        targetInClub = true;
        targetClubRole = 'president';
        return jsonResponse({ success: true });
      }
      return jsonResponse([], 404);
    });

    // 1. Prime session cache for target and admin
    expect((await svc.verifySession(targetToken))?.role).toBe('jugador');
    expect((await svc.verifySession(adminToken))?.role).toBe('superadmin');
    expect(authUserFetches).toBe(2);

    // 2. setUserRole invalidates target's session cache
    expect(
      (
        await svc.setUserRole({
          accessToken: adminToken,
          targetUsername: 'TargetPlayer',
          newRole: 'representante'
        })
      ).success
    ).toBe(true);
    const afterRoleChange = await svc.verifySession(targetToken);
    expect(afterRoleChange?.role).toBe('representante');
    expect(authUserFetches).toBe(3);

    // 3. purchaseCosmetic invalidates caller's session cache
    expect((await svc.purchaseCosmetic(targetToken, 'frame_gold')).success).toBe(true);
    const afterPurchase = await svc.verifySession(targetToken);
    expect(afterPurchase?.coins).toBe(300);
    expect(authUserFetches).toBe(4);

    // 4. Club membership cache & invalidation on promoteClubMember, leaveOrKickClubMember, createClub, respondClubInvite
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toEqual({
      clubId: 'club-55',
      role: 'member'
    });
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toEqual({
      clubId: 'club-55',
      role: 'member'
    });
    expect(clubMemberFetches).toBe(1);

    await svc.promoteClubMember(adminToken, 'target-1', 'captain');
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toEqual({
      clubId: 'club-55',
      role: 'captain'
    });
    expect(clubMemberFetches).toBe(2);

    await svc.leaveOrKickClubMember(targetToken, null);
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toBeNull();
    expect(clubMemberFetches).toBe(3);

    await svc.createClub(targetToken, { name: 'New Club', acronym: 'NEW' });
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toEqual({
      clubId: 'club-55',
      role: 'president'
    });
    expect(clubMemberFetches).toBe(4);

    await svc.respondClubInvite(targetToken, 'inv-1', true);
    expect(await svc.fetchUserClubMembership('target-1', targetToken)).toEqual({
      clubId: 'club-55',
      role: 'president'
    });
    expect(clubMemberFetches).toBe(5);

    // 5. deleteAccount invalidates session & club membership caches
    expect((await svc.deleteAccount(targetToken)).success).toBe(true);
    const internalSessionCache = (svc as any).sessionCache as Map<string, unknown>;
    const targetHash = createHash('sha256').update(targetToken).digest('hex');
    expect(internalSessionCache.has(targetHash)).toBe(false);
    const internalClubCache = (svc as any).clubMembershipCache as Map<string, unknown>;
    expect(internalClubCache.has('target-1')).toBe(false);
  });

  it('caps sessionCache size at 2,000 entries via bounded eviction so memory cannot grow unbounded', () => {
    const svc = new AuthService();
    const profile = {
      id: 'user-cap',
      username: 'CapUser',
      displayName: 'CapUser',
      email: 'cap@example.com',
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

    for (let i = 0; i < 2_050; i++) {
      (svc as any).cacheVerifiedSession(`bounded-token-${i}`, { ...profile, id: `user-${i}` });
    }

    const internalSessionCache = (svc as any).sessionCache as Map<string, unknown>;
    expect(internalSessionCache.size).toBe(2_000);
    // Oldest token (0) was evicted, newest token (2049) is retained
    const oldestHash = createHash('sha256').update('bounded-token-0').digest('hex');
    const newestHash = createHash('sha256').update('bounded-token-2049').digest('hex');
    expect(internalSessionCache.has(oldestHash)).toBe(false);
    expect(internalSessionCache.has(newestHash)).toBe(true);
  });
});
