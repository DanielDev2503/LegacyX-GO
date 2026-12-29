import { afterEach, describe, expect, it, vi } from 'vitest';
import type http from 'node:http';
import { AuthService, authService, type UserRole } from '../src/auth/AuthService.js';
import { createHttpServer } from '../src/index.js';

const CANARY_SERVICE_ROLE_KEY = 'canary-service-role-key';

interface RecordedFetchCall {
  url: string;
  headers: Record<string, string>;
  body?: string;
}

function createMockSupabaseFetch(options: {
  roleByToken?: Record<
    string,
    { id: string; username: string; role: UserRole; isVerified?: boolean }
  >;
  rpcResponse?: { ok?: boolean; status?: number; body?: unknown };
}) {
  const calls: RecordedFetchCall[] = [];
  const roleByToken = options.roleByToken ?? {};

  const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      headers[k.toLowerCase()] = String(v);
    }
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ url, headers, body });

    if (url.includes('/auth/v1/user')) {
      const auth = headers['authorization'] || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      const user = roleByToken[token];
      if (!user) {
        return new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401 });
      }
      return new Response(JSON.stringify({ id: user.id }), { status: 200 });
    }

    if (url.includes('/rest/v1/profiles?')) {
      const match = url.match(/id=eq\.([^&]+)/);
      const userId = match ? decodeURIComponent(match[1]!) : '';
      const user = Object.values(roleByToken).find((u) => u.id === userId);
      if (!user) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(
        JSON.stringify([
          {
            id: user.id,
            username: user.username,
            display_name: user.username,
            email: `${user.username.toLowerCase()}@example.com`,
            role: user.role,
            is_verified: user.isVerified ?? true,
            name_changed: false
          }
        ]),
        { status: 200 }
      );
    }

    if (url.includes('/rest/v1/player_rankings?')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    if (url.includes('/rest/v1/rpc/admin_set_user_role')) {
      const status = options.rpcResponse?.status ?? 200;
      const respBody = options.rpcResponse?.body ?? { success: true };
      return new Response(JSON.stringify(respBody), { status });
    }

    if (url.includes('/rest/v1/rpc/check_account_availability')) {
      return new Response(JSON.stringify({ username_taken: false, email_taken: false }), {
        status: 200
      });
    }

    if (url.includes('/auth/v1/signup')) {
      return new Response(JSON.stringify({ user: { id: 'new-superadmin-id' } }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
  });

  return { mockFetch, calls };
}

describe('setUserRole & POST /api/auth/role superadmin authorization and service-role isolation', () => {
  const originalFetch = globalThis.fetch;
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalSuperadminIdentifiers = process.env.SUPERADMIN_IDENTIFIERS;
  const servers: http.Server[] = [];

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    if (originalServiceRoleKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey;
    }
    if (originalSuperadminIdentifiers === undefined) {
      delete process.env.SUPERADMIN_IDENTIFIERS;
    } else {
      process.env.SUPERADMIN_IDENTIFIERS = originalSuperadminIdentifiers;
    }
    vi.restoreAllMocks();
    while (servers.length > 0) {
      const srv = servers.pop()!;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  async function startHttpServer(): Promise<{ baseUrl: string }> {
    const srv = createHttpServer();
    servers.push(srv);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const address = srv.address() as { port: number };
    return { baseUrl: `http://127.0.0.1:${address.port}` };
  }

  describe('AuthService.setUserRole unit security', () => {
    it('rejects empty and whitespace-only access tokens without calling Supabase or leaking serviceRoleKey', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      const { mockFetch, calls } = createMockSupabaseFetch({});
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const emptyRes = await svc.setUserRole({
        accessToken: '',
        targetUsername: 'canary_user',
        newRole: 'superadmin'
      });
      const wsRes = await svc.setUserRole({
        accessToken: '    \t  ',
        targetUsername: 'canary_user',
        newRole: 'superadmin'
      });

      expect(emptyRes.success).toBe(false);
      expect(wsRes.success).toBe(false);
      expect(calls).toHaveLength(0);
    });

    it('rejects invalid tokens without calling admin_set_user_role', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      const { mockFetch, calls } = createMockSupabaseFetch({});
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const res = await svc.setUserRole({
        accessToken: 'invalid-jwt-token',
        targetUsername: 'canary_user',
        newRole: 'superadmin'
      });

      expect(res.success).toBe(false);
      expect(calls.some((c) => c.url.includes('admin_set_user_role'))).toBe(false);
      expect(
        calls.some((c) => c.headers['authorization'] === `Bearer ${CANARY_SERVICE_ROLE_KEY}`)
      ).toBe(false);
    });

    it('rejects verified non-superadmin callers (jugador and representante) without calling admin_set_user_role', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      const { mockFetch, calls } = createMockSupabaseFetch({
        roleByToken: {
          'jugador-jwt': { id: 'u-jug', username: 'RegularPlayer', role: 'jugador' },
          'rep-jwt': { id: 'u-rep', username: 'RepUser', role: 'representante' }
        }
      });
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const jugRes = await svc.setUserRole({
        accessToken: 'jugador-jwt',
        targetUsername: 'canary_user',
        newRole: 'superadmin'
      });
      const repRes = await svc.setUserRole({
        accessToken: 'rep-jwt',
        targetUsername: 'canary_user',
        newRole: 'superadmin'
      });

      expect(jugRes.success).toBe(false);
      expect(repRes.success).toBe(false);
      expect(calls.some((c) => c.url.includes('admin_set_user_role'))).toBe(false);
    });

    it('rejects invalid role values and empty targetUsername before calling Supabase', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      const { mockFetch, calls } = createMockSupabaseFetch({
        roleByToken: {
          'superadmin-jwt': { id: 'u-sa', username: 'RootAdmin', role: 'superadmin' }
        }
      });
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const badRole = await svc.setUserRole({
        accessToken: 'superadmin-jwt',
        targetUsername: 'canary_user',
        newRole: 'owner' as UserRole
      });
      const emptyUser = await svc.setUserRole({
        accessToken: 'superadmin-jwt',
        targetUsername: '   ',
        newRole: 'representante'
      });

      expect(badRole.success).toBe(false);
      expect(emptyUser.success).toBe(false);
      expect(calls).toHaveLength(0);
    });

    it('allows verified superadmin callers and invokes admin_set_user_role with caller bearer token (never serviceRoleKey)', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      const { mockFetch, calls } = createMockSupabaseFetch({
        roleByToken: {
          'superadmin-jwt': { id: 'u-sa', username: 'RootAdmin', role: 'superadmin' }
        }
      });
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const res = await svc.setUserRole({
        accessToken: '  superadmin-jwt  ',
        targetUsername: '  target_player  ',
        newRole: 'representante'
      });

      expect(res.success).toBe(true);
      const rpcCall = calls.find((c) => c.url.includes('/rest/v1/rpc/admin_set_user_role'));
      expect(rpcCall).toBeDefined();
      expect(rpcCall?.headers['authorization']).toBe('Bearer superadmin-jwt');
      expect(rpcCall?.headers['apikey']).toBeDefined();
      expect(rpcCall?.headers['apikey']).not.toBe(CANARY_SERVICE_ROLE_KEY);
      expect(JSON.parse(rpcCall?.body || '{}')).toEqual({
        p_target_username: 'target_player',
        p_new_role: 'representante'
      });
    });

    it('preserves internal superadmin auto-elevation in AuthService.register using serviceRoleKey', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = CANARY_SERVICE_ROLE_KEY;
      process.env.SUPERADMIN_IDENTIFIERS = 'bootstrap_admin';
      const { mockFetch, calls } = createMockSupabaseFetch({});
      globalThis.fetch = mockFetch as any;

      const svc = new AuthService();
      const res = await svc.register({
        username: 'bootstrap_admin',
        email: 'admin@example.com',
        password: 'StrongPassword123!'
      });

      expect(res.success).toBe(true);
      const rpcCall = calls.find((c) => c.url.includes('/rest/v1/rpc/admin_set_user_role'));
      expect(rpcCall).toBeDefined();
      expect(rpcCall?.headers['authorization']).toBe(`Bearer ${CANARY_SERVICE_ROLE_KEY}`);
      expect(rpcCall?.headers['apikey']).toBe(CANARY_SERVICE_ROLE_KEY);
    });
  });

  describe('POST /api/auth/role HTTP integration', () => {
    it('returns 401 for missing or whitespace-only Authorization header and never calls admin_set_user_role', async () => {
      const { baseUrl } = await startHttpServer();
      const setRoleSpy = vi.spyOn(authService, 'setUserRole');
      const verifySpy = vi.spyOn(authService, 'verifySession');

      const missingHeaderRes = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'canary_user', role: 'superadmin' })
      });
      expect(missingHeaderRes.status).toBe(401);

      const whitespaceHeaderRes = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer    '
        },
        body: JSON.stringify({ username: 'canary_user', role: 'superadmin' })
      });
      expect(whitespaceHeaderRes.status).toBe(401);

      expect(verifySpy).not.toHaveBeenCalled();
      expect(setRoleSpy).not.toHaveBeenCalled();
    });

    it('returns 401 when bearer token does not resolve to a valid session', async () => {
      const { baseUrl } = await startHttpServer();
      vi.spyOn(authService, 'verifySession').mockResolvedValue(null);
      const setRoleSpy = vi.spyOn(authService, 'setUserRole');

      const res = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer invalid-token'
        },
        body: JSON.stringify({ username: 'canary_user', role: 'superadmin' })
      });

      expect(res.status).toBe(401);
      expect(setRoleSpy).not.toHaveBeenCalled();
    });

    it('returns 403 when authenticated caller is not a superadmin', async () => {
      const { baseUrl } = await startHttpServer();
      vi.spyOn(authService, 'verifySession').mockResolvedValue({
        id: 'u-rep',
        username: 'RepUser',
        displayName: 'RepUser',
        email: 'rep@example.com',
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
      });
      const setRoleSpy = vi.spyOn(authService, 'setUserRole');

      const res = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer rep-token'
        },
        body: JSON.stringify({ username: 'canary_user', role: 'superadmin' })
      });

      expect(res.status).toBe(403);
      expect(setRoleSpy).not.toHaveBeenCalled();
    });

    it('returns 400 for invalid role or missing username from a verified superadmin', async () => {
      const { baseUrl } = await startHttpServer();
      vi.spyOn(authService, 'verifySession').mockResolvedValue({
        id: 'u-sa',
        username: 'RootAdmin',
        displayName: 'RootAdmin',
        email: 'root@example.com',
        role: 'superadmin',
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
      });
      const setRoleSpy = vi.spyOn(authService, 'setUserRole');

      const badRoleRes = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer superadmin-token'
        },
        body: JSON.stringify({ username: 'canary_user', role: 'admin_root' })
      });
      expect(badRoleRes.status).toBe(400);

      const missingUserRes = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer superadmin-token'
        },
        body: JSON.stringify({ username: '   ', role: 'representante' })
      });
      expect(missingUserRes.status).toBe(400);
      expect(setRoleSpy).not.toHaveBeenCalled();
    });

    it('returns 200 when a verified superadmin submits a valid role update', async () => {
      const { baseUrl } = await startHttpServer();
      vi.spyOn(authService, 'verifySession').mockResolvedValue({
        id: 'u-sa',
        username: 'RootAdmin',
        displayName: 'RootAdmin',
        email: 'root@example.com',
        role: 'superadmin',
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
      });
      const setRoleSpy = vi.spyOn(authService, 'setUserRole').mockResolvedValue({ success: true });

      const res = await originalFetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer superadmin-token'
        },
        body: JSON.stringify({ username: 'target_user', role: 'representante' })
      });

      expect(res.status).toBe(200);
      const json = (await res.json()) as { success: boolean };
      expect(json.success).toBe(true);
      expect(setRoleSpy).toHaveBeenCalledWith({
        accessToken: 'superadmin-token',
        targetUsername: 'target_user',
        newRole: 'representante'
      });
    });
  });
});
