import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  setupSignalingServer,
  getMeteredIceServers,
  resetCachedIceServers,
  type SignalingServerOptions
} from '../src/signalingServer.js';
import { AuthService, authService } from '../src/auth/AuthService.js';
import {
  verifyRecaptchaToken,
  setRecaptchaVerifierForTests
} from '../src/auth/RecaptchaService.js';

function html502Response(): Response {
  return new Response(
    '<html><head><title>502 Bad Gateway</title></head><body><h1>502 Bad Gateway</h1></body></html>',
    {
      status: 502,
      headers: { 'Content-Type': 'text/html' }
    }
  );
}

function html200Response(): Response {
  return new Response('<html><body>Unexpected proxy HTML</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' }
  });
}

function timeoutAbortFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(
          signal.reason ??
            Object.assign(new Error('The operation was aborted due to timeout'), {
              name: 'TimeoutError'
            })
        );
        return;
      }
      signal?.addEventListener(
        'abort',
        () => {
          reject(
            signal.reason ??
              Object.assign(new Error('The operation was aborted due to timeout'), {
                name: 'TimeoutError'
              })
          );
        },
        { once: true }
      );
    });
  });
}

async function createTestServer(opts?: SignalingServerOptions) {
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

function createMessageHelper(ws: WebSocket) {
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

  return { waitFor, queue };
}

async function waitUntil(cond: () => boolean, timeoutMs = 1500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

describe('Synchronous WebSocket setup, ICE negative-cache backoff, bounded upstream HTTP & ranked abort retries', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  const savedEnv: Record<string, string | undefined> = {};

  const envKeys = [
    'METERED_DOMAIN',
    'METERED_API_KEY',
    'METERED_ICE_FAILURE_BACKOFF_MS',
    'METERED_ICE_TIMEOUT_MS',
    'UPSTREAM_HTTP_TIMEOUT_MS',
    'EMAIL_HTTP_TIMEOUT_MS',
    'RECAPTCHA_HTTP_TIMEOUT_MS',
    'RECAPTCHA_SECRET_KEY',
    'BREVO_API_KEY',
    'RESEND_API_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'MATCH_TOKEN_SECRET'
  ];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
    }
    resetCachedIceServers();
    setRecaptchaVerifierForTests(null);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    resetCachedIceServers();
    setRecaptchaVerifierForTests(null);
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  describe('1. Synchronous WebSocket listener registration', () => {
    it('leaves zero entries in peerSockets, socketToPeerId, and socketIdentity when a client disconnects while getMeteredIceServers is pending', async () => {
      process.env.METERED_DOMAIN = 'slow.metered.live';
      process.env.METERED_API_KEY = 'secret-key';
      resetCachedIceServers();

      let resolveIceFetch!: (res: Response) => void;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveIceFetch = resolve;
          })
      );

      const srv = await createTestServer({ heartbeatIntervalMs: 5000 });
      cleanups.push(() => srv.close());

      const ws = new WebSocket(srv.url);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });

      // Populate socketIdentity via early IDENTIFY while ICE fetch is still pending
      ws.send(JSON.stringify({ type: 'IDENTIFY', clientSessionId: 'early-disconnect-session' }));
      await waitUntil(() => srv.handle.socketIdentity.size === 1);
      expect(srv.handle.peerSockets.size).toBe(1);
      expect(srv.handle.socketToPeerId.size).toBe(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Disconnect BEFORE getMeteredIceServers resolves
      ws.close();
      await waitUntil(
        () =>
          srv.handle.peerSockets.size === 0 &&
          srv.handle.socketToPeerId.size === 0 &&
          srv.handle.socketIdentity.size === 0
      );

      expect(srv.handle.peerSockets.size).toBe(0);
      expect(srv.handle.socketToPeerId.size).toBe(0);
      expect(srv.handle.socketIdentity.size).toBe(0);

      // Resolving ICE fetch afterward must not throw or re-populate maps
      resolveIceFetch(
        new Response(JSON.stringify([{ urls: 'stun:stun.relay.metered.ca:80' }]), { status: 200 })
      );
      await new Promise((r) => setTimeout(r, 30));

      expect(srv.handle.peerSockets.size).toBe(0);
      expect(srv.handle.socketToPeerId.size).toBe(0);
      expect(srv.handle.socketIdentity.size).toBe(0);
    });

    it('processes early signaling frames sent immediately after TCP connect before WELCOME or ice_config arrives', async () => {
      process.env.METERED_DOMAIN = 'delayed.metered.live';
      process.env.METERED_API_KEY = 'secret-key';
      resetCachedIceServers();

      let resolveIceFetch!: (res: Response) => void;
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveIceFetch = resolve;
          })
      );

      const srv = await createTestServer({ heartbeatIntervalMs: 5000 });
      cleanups.push(() => srv.close());

      const ws = new WebSocket(srv.url);
      cleanups.push(() => ws.close());
      const { waitFor } = createMessageHelper(ws);

      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });

      // Immediately send HEARTBEAT while getMeteredIceServers is still unresolved
      const sentAt = 1700000123;
      ws.send(JSON.stringify({ type: 'HEARTBEAT', timestamp: sentAt }));

      const pong = await waitFor((m) => m.type === 'pong', 1000);
      expect(pong.timestamp).toBe(sentAt);

      // Now resolve ICE fetch and verify normal handshake messages arrive
      resolveIceFetch(
        new Response(JSON.stringify([{ urls: 'stun:stun.relay.metered.ca:80' }]), { status: 200 })
      );

      const iceConfig = await waitFor((m) => m.type === 'ice_config', 1000);
      const welcome = await waitFor((m) => m.type === 'WELCOME', 1000);
      const roomList = await waitFor((m) => m.type === 'room_list', 1000);

      expect(Array.isArray(iceConfig.iceServers)).toBe(true);
      expect(welcome.peerId).toBeTruthy();
      expect(Array.isArray(roomList.rooms)).toBe(true);
    });
  });

  describe('2. Metered.ca negative-cache backoff TTL', () => {
    it('returns STUN fallback immediately during backoff window after failure, resets on resetCachedIceServers, and retries after TTL expires', async () => {
      process.env.METERED_DOMAIN = 'outage.metered.live';
      process.env.METERED_API_KEY = 'outage-key';
      process.env.METERED_ICE_FAILURE_BACKOFF_MS = '120';
      process.env.METERED_ICE_TIMEOUT_MS = '30';
      resetCachedIceServers();

      vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchSpy = timeoutAbortFetch();

      // First call times out and sets negative-cache backoff
      const first = await getMeteredIceServers();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(first[0]?.urls).toContain('stun:stun.l.google.com:19302');

      // Consecutive calls during backoff window return STUN fallback immediately without calling fetch
      const start = Date.now();
      const [second, third] = await Promise.all([getMeteredIceServers(), getMeteredIceServers()]);
      const elapsed = Date.now() - start;
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(elapsed).toBeLessThan(25);
      expect(second[0]?.urls).toContain('stun:stun.l.google.com:19302');
      expect(third[0]?.urls).toContain('stun:stun.l.google.com:19302');

      // resetCachedIceServers clears negative-cache backoff immediately
      resetCachedIceServers();
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify([{ urls: 'turn:recovered.relay.metered.ca:80' }]), {
          status: 200
        })
      );
      const afterReset = await getMeteredIceServers();
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(afterReset[0]?.urls).toBe('turn:recovered.relay.metered.ca:80');

      // Now test natural TTL expiration after another failure
      resetCachedIceServers();
      fetchSpy.mockResolvedValueOnce(html502Response());
      const failedAgain = await getMeteredIceServers();
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(failedAgain[0]?.urls).toContain('stun:stun.l.google.com:19302');

      // Wait for 120ms negative-cache TTL to expire
      await new Promise((r) => setTimeout(r, 150));
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify([{ urls: 'turn:after-ttl.relay.metered.ca:80' }]), {
          status: 200
        })
      );
      const afterTtl = await getMeteredIceServers();
      expect(fetchSpy).toHaveBeenCalledTimes(4);
      expect(afterTtl[0]?.urls).toBe('turn:after-ttl.relay.metered.ca:80');
    });
  });

  describe('3. Bounded upstream HTTP wrappers and safe JSON parsing in AuthService & RecaptchaService', () => {
    it('passes an AbortSignal on every upstream fetch in AuthService across auth, email, profile, ranked, delete, and social/chat endpoints', async () => {
      process.env.BREVO_API_KEY = 'brevo-test-key';
      process.env.RESEND_API_KEY = 'resend-test-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
      process.env.MATCH_TOKEN_SECRET = 'test-secret-abort-signals';

      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(console, 'info').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const seenCalls: Array<{ url: string; hasAbortSignal: boolean }> = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        seenCalls.push({
          url,
          hasAbortSignal: init?.signal instanceof AbortSignal
        });

        if (url.includes('api.brevo.com')) {
          return new Response('rate limited', { status: 429 });
        }
        if (url.includes('api.resend.com')) {
          return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/check_account_availability')) {
          return new Response(JSON.stringify({ username_taken: false, email_taken: false }), {
            status: 200
          });
        }
        if (url.includes('/auth/v1/signup')) {
          return new Response(JSON.stringify({ user: { id: 'u-1' } }), { status: 200 });
        }
        if (url.includes('/auth/v1/verify')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/refresh_verification_code')) {
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/verify_account_code')) {
          return new Response(JSON.stringify({ success: true, user_id: 'u-1' }), { status: 200 });
        }
        if (url.includes('/auth/v1/resend')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
          return new Response(
            JSON.stringify({ found: true, id: 'u-1', email: 'u1@example.test', is_verified: true }),
            { status: 200 }
          );
        }
        if (url.includes('/auth/v1/token?grant_type=password')) {
          return new Response(
            JSON.stringify({ access_token: 'tok-1', refresh_token: 'ref-1', user: { id: 'u-1' } }),
            { status: 200 }
          );
        }
        if (url.includes('/auth/v1/user')) {
          return new Response(JSON.stringify({ id: 'u-1' }), { status: 200 });
        }
        if (url.includes('/rest/v1/profiles')) {
          if (
            url.includes('avatar_url') &&
            seenCalls.filter((c) => c.url.includes('/rest/v1/profiles')).length === 1
          ) {
            return new Response(JSON.stringify({ message: 'column missing' }), { status: 400 });
          }
          return new Response(
            JSON.stringify([
              {
                id: 'u-1',
                username: 'alpha',
                display_name: 'alpha',
                email: 'u1@example.test',
                role: 'jugador',
                is_verified: true,
                name_changed: false
              }
            ]),
            { status: 200 }
          );
        }
        if (url.includes('/rest/v1/player_rankings')) {
          return new Response(JSON.stringify([{ player_id: 'u-1', elo: 1200 }]), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/delete_own_account')) {
          return new Response(JSON.stringify({ success: false, error: 'rpc fallback' }), {
            status: 200
          });
        }
        if (url.includes('/auth/v1/admin/users/')) {
          return new Response('', { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/report_ranked_match')) {
          return new Response(JSON.stringify({ success: true, status: 'COMPLETED' }), {
            status: 200
          });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      });

      const svc = new AuthService();

      await svc.register({
        username: 'alpha_user',
        email: 'u1@example.test',
        password: 'Password123!'
      });
      await svc.verifyCode({ email: 'u1@example.test', code: '123456' });
      await svc.resendVerificationCode('u1@example.test');
      const prevBrevo = process.env.BREVO_API_KEY;
      const prevResend = process.env.RESEND_API_KEY;
      process.env.BREVO_API_KEY = '';
      process.env.RESEND_API_KEY = '';
      await svc.resendVerificationCode('u1@example.test');
      process.env.BREVO_API_KEY = prevBrevo;
      process.env.RESEND_API_KEY = prevResend;
      await svc.login({ identifier: 'alpha_user', password: 'Password123!' });
      await svc.verifySession('tok-1');
      await svc.deleteAccount('tok-1');

      const matchToken = svc.issueMatchToken({
        roomId: 'R1',
        hostUserId: 'u-1',
        stadiumId: 'mediano',
        participantUserIds: ['u-1', 'u-2']
      });
      await svc.reportRankedMatch({
        matchToken,
        hostUserId: 'u-1',
        stadiumId: 'mediano',
        durationSeconds: 180,
        redScore: 2,
        blueScore: 1,
        winner: 'red',
        status: 'COMPLETED',
        participants: [
          { userId: 'u-1', team: 'red', elo: 1200, goals: 2, assists: 0, saves: 0, isMvp: true },
          { userId: 'u-2', team: 'blue', elo: 1000, goals: 1, assists: 0, saves: 1, isMvp: false }
        ]
      });

      expect(seenCalls.length).toBeGreaterThanOrEqual(15);
      for (const call of seenCalls) {
        expect(call.hasAbortSignal, `Expected AbortSignal on ${call.url}`).toBe(true);
      }
      // Confirm Brevo, Resend, signup, verify, resend, token, user, profiles (extended + base), rankings, admin delete, RPC were all exercised
      expect(seenCalls.some((c) => c.url.includes('api.brevo.com'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('api.resend.com'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/signup'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/verify'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/resend'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/token'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/user'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/auth/v1/admin/users/'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/rest/v1/profiles'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/rest/v1/player_rankings'))).toBe(true);
      expect(seenCalls.some((c) => c.url.includes('/rest/v1/rpc/'))).toBe(true);
    });

    it('returns structured errors (or null) without throwing SyntaxError when upstream returns HTML 502 or invalid HTML 200', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const svc = new AuthService();

      // 1. HTML 502 on signup during register
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/rest/v1/rpc/check_account_availability')) {
          return new Response(JSON.stringify({ username_taken: false, email_taken: false }), {
            status: 200
          });
        }
        return html502Response();
      });

      const regRes = await svc.register({
        username: 'html_user',
        email: 'html@example.test',
        password: 'Password123!'
      });
      expect(regRes.success).toBe(false);
      expect(typeof regRes.error).toBe('string');
      expect(regRes.error!.length).toBeGreaterThan(0);

      // 2. HTML 502 on login token endpoint
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
          return new Response(
            JSON.stringify({ found: true, id: 'u-1', email: 'html@example.test' }),
            { status: 200 }
          );
        }
        return html502Response();
      });

      const loginRes = await svc.login({ identifier: 'html_user', password: 'Password123!' });
      expect(loginRes.success).toBe(false);
      expect(typeof loginRes.error).toBe('string');

      // 3. HTML 200 proxy page on fetchFullProfile -> returns null instead of SyntaxError
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(html200Response());
      const profile = await svc.fetchFullProfile('u-1');
      expect(profile).toBeNull();

      // 4. HTML 502 on verifyCode & resendVerificationCode & deleteAccount
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(html502Response());
      const verifyRes = await svc.verifyCode({ email: 'html@example.test', code: '123456' });
      expect(verifyRes.success).toBe(false);
      expect(typeof verifyRes.error).toBe('string');

      const resendRes = await svc.resendVerificationCode('html@example.test');
      expect(resendRes.success).toBe(false);
      expect(typeof resendRes.error).toBe('string');

      const delRes = await svc.deleteAccount('some-token');
      expect(delRes.success).toBe(false);
      expect(typeof delRes.error).toBe('string');
    });

    it('aborts hung upstream requests within configured timeout budget and returns structured errors', async () => {
      process.env.UPSTREAM_HTTP_TIMEOUT_MS = '30';
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      timeoutAbortFetch();

      const svc = new AuthService();

      const start = Date.now();
      const [loginRes, regRes, profile] = await Promise.all([
        svc.login({ identifier: 'hung_user', password: 'Password123!' }),
        svc.register({
          username: 'hung_user',
          email: 'hung@example.test',
          password: 'Password123!'
        }),
        svc.fetchFullProfile('u-hung')
      ]);
      const elapsed = Date.now() - start;

      expect(elapsed).toBeLessThan(500);
      expect(loginRes.success).toBe(false);
      expect(typeof loginRes.error).toBe('string');
      expect(regRes.success).toBe(false);
      expect(typeof regRes.error).toBe('string');
      expect(profile).toBeNull();
    });

    it('bounds RecaptchaService.verifyRecaptchaToken with AbortSignal and handles HTML 502 and timeouts', async () => {
      process.env.RECAPTCHA_SECRET_KEY = 'recaptcha-test-secret';
      process.env.RECAPTCHA_HTTP_TIMEOUT_MS = '30';

      // HTML 200 non-JSON
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(html200Response());
      const htmlRes = await verifyRecaptchaToken('valid-token');
      expect(htmlRes.ok).toBe(false);
      expect(htmlRes.code).toBe('CAPTCHA_UNAVAILABLE');
      expect(spy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);

      // Timeout
      timeoutAbortFetch();
      const start = Date.now();
      const timeoutRes = await verifyRecaptchaToken('valid-token');
      expect(Date.now() - start).toBeLessThan(500);
      expect(timeoutRes.ok).toBe(false);
      expect(timeoutRes.code).toBe('CAPTCHA_UNAVAILABLE');
    });
  });

  describe('4. Ranked match abort retries and reportRankedMatch RPC failure logging', () => {
    it('retries transient abortRankedMatch failures and stops once a retry succeeds', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(authService, 'verifySession').mockResolvedValue({
        id: 'host-user-1',
        username: 'RankedHost',
        displayName: 'RankedHost',
        email: 'host@example.test',
        role: 'superadmin',
        isVerified: true,
        nameChanged: false,
        elo: 1200,
        matchesPlayed: 5,
        wins: 3,
        losses: 2,
        draws: 0,
        goals: 5,
        assists: 2,
        saves: 1,
        mvpCount: 1
      });

      const abortSpy = vi
        .spyOn(authService, 'abortRankedMatch')
        .mockResolvedValueOnce({ success: false, error: 'temporary 503' })
        .mockRejectedValueOnce(new Error('transient socket reset'))
        .mockResolvedValueOnce({ success: true });

      const srv = await createTestServer({
        heartbeatIntervalMs: 5000,
        rankedAbortMaxRetries: 3,
        rankedAbortRetryBaseDelayMs: 10,
        rankedAbortRetryMaxDelayMs: 40
      });
      cleanups.push(() => srv.close());

      const host = new WebSocket(srv.url);
      cleanups.push(() => host.close());
      const { waitFor } = createMessageHelper(host);
      await waitFor((m) => m.type === 'WELCOME');
      await waitFor((m) => m.type === 'room_list');

      host.send(
        JSON.stringify({
          type: 'ROOM_CREATE',
          name: 'Ranked Retry Room',
          stadiumId: 'mediano',
          maxPlayers: 4,
          roomType: 'ranked',
          accessToken: 'host-jwt'
        })
      );
      const created = await waitFor((m) => m.type === 'ROOM_CREATED');
      const room = srv.handle.registry.getRoomById(created.roomId)!;
      room.activeMatchToken = 'signed-token-transient';

      // Explicit ROOM_LEAVE destroys the room and triggers maybeAbortRankedRoomMatch
      host.send(JSON.stringify({ type: 'ROOM_LEAVE', roomId: created.roomId }));

      await waitUntil(() => abortSpy.mock.calls.length === 3, 1500);
      await new Promise((r) => setTimeout(r, 60));

      // Must stop after succeeding on attempt 3
      expect(abortSpy).toHaveBeenCalledTimes(3);
      // Two failed attempts logged
      const abortLogs = errorSpy.mock.calls.filter((c) =>
        String(c[0]).includes('Failed to abort ranked match')
      );
      expect(abortLogs).toHaveLength(2);
    });

    it('stops after the configured retry limit (3 retries = 4 attempts) and logs final failure when all retries fail', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(authService, 'verifySession').mockResolvedValue({
        id: 'host-user-2',
        username: 'RankedHost2',
        displayName: 'RankedHost2',
        email: 'host2@example.test',
        role: 'superadmin',
        isVerified: true,
        nameChanged: false,
        elo: 1200,
        matchesPlayed: 5,
        wins: 3,
        losses: 2,
        draws: 0,
        goals: 5,
        assists: 2,
        saves: 1,
        mvpCount: 1
      });

      const abortSpy = vi
        .spyOn(authService, 'abortRankedMatch')
        .mockResolvedValue({ success: false, error: 'supabase persistent 503' });

      const srv = await createTestServer({
        heartbeatIntervalMs: 5000,
        rankedAbortMaxRetries: 3,
        rankedAbortRetryBaseDelayMs: 10,
        rankedAbortRetryMaxDelayMs: 40
      });
      cleanups.push(() => srv.close());

      const host = new WebSocket(srv.url);
      cleanups.push(() => host.close());
      const { waitFor } = createMessageHelper(host);
      await waitFor((m) => m.type === 'WELCOME');
      await waitFor((m) => m.type === 'room_list');

      host.send(
        JSON.stringify({
          type: 'ROOM_CREATE',
          name: 'Ranked Exhaust Room',
          stadiumId: 'mediano',
          maxPlayers: 4,
          roomType: 'ranked',
          accessToken: 'host-jwt-2'
        })
      );
      const created = await waitFor((m) => m.type === 'ROOM_CREATED');
      const room = srv.handle.registry.getRoomById(created.roomId)!;
      room.activeMatchToken = 'signed-token-exhaust';

      host.send(JSON.stringify({ type: 'ROOM_LEAVE', roomId: created.roomId }));

      await waitUntil(() => abortSpy.mock.calls.length === 4, 1500);
      await new Promise((r) => setTimeout(r, 80));

      // 1 initial attempt + 3 retries = 4 total calls
      expect(abortSpy).toHaveBeenCalledTimes(4);
      const abortLogs = errorSpy.mock.calls.filter((c) =>
        String(c[0]).includes('Failed to abort ranked match')
      );
      expect(abortLogs).toHaveLength(4);
      expect(abortLogs[3]?.[1]).toMatchObject({
        hostUserId: 'host-user-2',
        attempt: 4,
        maxAttempts: 4,
        finalFailure: true,
        error: 'supabase persistent 503'
      });
    });

    it('logs RPC failure details in AuthService.reportRankedMatch before returning { success: false, error }', async () => {
      process.env.MATCH_TOKEN_SECRET = 'test-secret-report-log';
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const svc = new AuthService();
      const token = svc.issueMatchToken({
        roomId: 'RANK_LOG',
        hostUserId: 'host-log-1',
        stadiumId: 'mediano',
        participantUserIds: ['host-log-1', 'guest-log-2']
      });

      // Case 1: RPC HTTP 502 HTML failure (caught exception)
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(html502Response());
      const res1 = await svc.abortRankedMatch({
        matchToken: token,
        hostUserId: 'host-log-1',
        stadiumId: 'mediano'
      });
      expect(res1.success).toBe(false);
      expect(res1.error).toContain('502');
      expect(errorSpy).toHaveBeenCalledWith(
        '[AuthService] report_ranked_match RPC failed:',
        expect.objectContaining({
          hostUserId: 'host-log-1',
          stadiumId: 'mediano',
          status: 'ABORTED'
        })
      );

      // Case 2: RPC returns 200 with { success: false, error: 'already reported' }
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, error: 'already reported' }), { status: 200 })
      );
      const res2 = await svc.abortRankedMatch({
        matchToken: token,
        hostUserId: 'host-log-1',
        stadiumId: 'mediano'
      });
      expect(res2.success).toBe(false);
      expect(res2.error).toBe('already reported');
      expect(errorSpy).toHaveBeenCalledWith(
        '[AuthService] report_ranked_match RPC returned failure:',
        expect.objectContaining({
          hostUserId: 'host-log-1',
          stadiumId: 'mediano',
          status: 'ABORTED',
          error: 'already reported'
        })
      );
    });
  });
});
