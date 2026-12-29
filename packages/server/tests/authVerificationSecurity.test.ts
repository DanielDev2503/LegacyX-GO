import http from 'node:http';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthService } from '../src/auth/AuthService';

function jsonResponse(body: unknown, status: number = 200) {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => body
  };
}

describe('AuthService verification code & pre-auth email leak prevention', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    MATCH_TOKEN_SECRET: process.env.MATCH_TOKEN_SECRET
  };

  beforeEach(() => {
    process.env.NODE_ENV = 'production';
    process.env.SUPABASE_URL = 'https://test-auth-verification.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'test-supabase-publishable-key';
    process.env.MATCH_TOKEN_SECRET = 'test-match-token-secret-auth-verification';
    process.env.BREVO_API_KEY = '';
    process.env.RESEND_API_KEY = '';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.BREVO_API_KEY === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = originalEnv.BREVO_API_KEY;
    if (originalEnv.RESEND_API_KEY === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalEnv.RESEND_API_KEY;
    if (originalEnv.SUPABASE_URL === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalEnv.SUPABASE_URL;
    if (originalEnv.SUPABASE_PUBLISHABLE_KEY === undefined)
      delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = originalEnv.SUPABASE_PUBLISHABLE_KEY;
    if (originalEnv.MATCH_TOKEN_SECRET === undefined) delete process.env.MATCH_TOKEN_SECRET;
    else process.env.MATCH_TOKEN_SECRET = originalEnv.MATCH_TOKEN_SECRET;
    vi.restoreAllMocks();
  });

  it('register does not return verificationCode or log it when email provider keys are unset', async () => {
    let generatedCode = '';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/rest/v1/rpc/check_account_availability')) {
        return jsonResponse({ username_taken: false, email_taken: false });
      }
      if (url.includes('/auth/v1/signup')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        generatedCode = parsed?.data?.verification_code || '';
        return jsonResponse({ user: { id: 'user-reg-1', email: parsed.email } });
      }
      return jsonResponse({}, 404);
    }) as any;

    const svc = new AuthService();
    const res = await svc.register({
      username: 'canary_reg',
      email: 'canary@example.test',
      password: 'TestPassword123'
    });

    expect(generatedCode).toMatch(/^\d{6}$/);
    expect(res.success).toBe(true);
    expect(res.requiresVerification).toBe(true);
    expect(res.emailDelivered).toBe(false);
    expect('verificationCode' in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain(generatedCode);

    const allLogs = [
      ...logSpy.mock.calls.flat().map(String),
      ...infoSpy.mock.calls.flat().map(String),
      ...warnSpy.mock.calls.flat().map(String),
      ...errorSpy.mock.calls.flat().map(String)
    ].join('\n');
    expect(allLogs).not.toContain(generatedCode);
  });

  it('resendVerificationCode does not return verificationCode or log it when email delivery fails', async () => {
    let refreshedCode = '';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/auth/v1/resend')) {
        return jsonResponse({});
      }
      if (url.includes('/rest/v1/rpc/refresh_verification_code')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        refreshedCode = parsed?.p_new_code || '';
        return jsonResponse({ success: true });
      }
      return jsonResponse({}, 404);
    }) as any;

    const svc = new AuthService();
    const res = await svc.resendVerificationCode('canary@example.test');

    expect(refreshedCode).toMatch(/^\d{6}$/);
    expect(res.success).toBe(true);
    expect(res.emailDelivered).toBe(false);
    expect('verificationCode' in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain(refreshedCode);

    const allLogs = [
      ...logSpy.mock.calls.flat().map(String),
      ...infoSpy.mock.calls.flat().map(String),
      ...warnSpy.mock.calls.flat().map(String),
      ...errorSpy.mock.calls.flat().map(String)
    ].join('\n');
    expect(allLogs).not.toContain(refreshedCode);
  });

  it('login validates password before checking verification status and does not leak email or code on wrong password', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
        return jsonResponse({
          found: true,
          id: 'user-unverified-1',
          username: 'canary_reg',
          email: 'canary@example.test',
          is_verified: false
        });
      }
      if (url.includes('/auth/v1/token?grant_type=password')) {
        return jsonResponse(
          { error: 'invalid_grant', error_description: 'Invalid login credentials' },
          400
        );
      }
      return jsonResponse({}, 404);
    }) as any;

    const svc = new AuthService();
    const res = await svc.login({
      identifier: 'canary_reg',
      password: 'wrong_password_123'
    });

    expect(res.success).toBe(false);
    expect(res.requiresVerification).toBeUndefined();
    expect(res.email).toBeUndefined();
    expect('verificationCode' in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain('canary@example.test');
    expect(calls.some((u) => u.includes('/auth/v1/token?grant_type=password'))).toBe(true);
    expect(calls.some((u) => u.includes('/auth/v1/resend'))).toBe(false);
    expect(calls.some((u) => u.includes('/rest/v1/rpc/refresh_verification_code'))).toBe(false);
  });

  it('login handles Supabase email_not_confirmed without disclosing the account email', async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
        return jsonResponse({
          found: true,
          id: 'user-unverified-2',
          username: 'canary_reg',
          email: 'secret-canary@example.test',
          is_verified: false
        });
      }
      if (url.includes('/auth/v1/token?grant_type=password')) {
        return jsonResponse(
          {
            error: 'invalid_grant',
            error_code: 'email_not_confirmed',
            error_description: 'Email not confirmed'
          },
          400
        );
      }
      return jsonResponse({}, 404);
    }) as any;

    const svc = new AuthService();
    const res = await svc.login({
      identifier: 'canary_reg',
      password: 'TestPassword123'
    });

    expect(res.success).toBe(false);
    expect(res.requiresVerification).toBe(true);
    expect(res.email).toBeUndefined();
    expect('verificationCode' in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain('secret-canary@example.test');
  });

  it('login triggers resend after valid password for unverified profile without returning verificationCode', async () => {
    let refreshedCode = '';
    const calls: string[] = [];

    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.includes('/rest/v1/rpc/resolve_login_identifier')) {
        return jsonResponse({
          found: true,
          id: 'user-unverified-3',
          username: 'canary_reg',
          email: 'canary@example.test',
          is_verified: false
        });
      }
      if (url.includes('/auth/v1/token?grant_type=password')) {
        return jsonResponse({
          access_token: 'valid-access-token',
          refresh_token: 'valid-refresh-token',
          user: { id: 'user-unverified-3' }
        });
      }
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse([
          {
            id: 'user-unverified-3',
            username: 'canary_reg',
            display_name: 'canary_reg',
            email: 'canary@example.test',
            role: 'jugador',
            is_verified: false,
            name_changed: false
          }
        ]);
      }
      if (url.includes('/rest/v1/player_rankings')) {
        return jsonResponse([]);
      }
      if (url.includes('/auth/v1/resend')) {
        return jsonResponse({});
      }
      if (url.includes('/rest/v1/rpc/refresh_verification_code')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        refreshedCode = parsed?.p_new_code || '';
        return jsonResponse({ success: true });
      }
      return jsonResponse({}, 404);
    }) as any;

    const svc = new AuthService();
    const res = await svc.login({
      identifier: 'canary_reg',
      password: 'TestPassword123'
    });

    expect(res.success).toBe(false);
    expect(res.requiresVerification).toBe(true);
    expect(res.email).toBe('canary@example.test');
    expect('verificationCode' in res).toBe(false);
    expect(refreshedCode).toMatch(/^\d{6}$/);
    expect(JSON.stringify(res)).not.toContain(refreshedCode);
    expect(calls.some((u) => u.includes('/rest/v1/rpc/refresh_verification_code'))).toBe(true);
  });

  it('HTTP auth endpoints pass production reproduction check without leaking verificationCode or account email', async () => {
    const accounts = new Map<
      string,
      {
        id: string;
        username: string;
        email: string;
        password: string;
        is_verified: boolean;
        code: string;
      }
    >();

    const mockSupabase = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      const url = req.url || '';

      res.setHeader('Content-Type', 'application/json');

      if (url === '/rest/v1/rpc/check_account_availability') {
        const usernameTaken = [...accounts.values()].some((a) => a.username === body.p_username);
        const emailTaken = [...accounts.values()].some((a) => a.email === body.p_email);
        res.writeHead(200);
        return res.end(JSON.stringify({ username_taken: usernameTaken, email_taken: emailTaken }));
      }
      if (url === '/auth/v1/signup') {
        const id = `uid-${accounts.size + 1}`;
        accounts.set(body.email, {
          id,
          username: body.data?.username || '',
          email: body.email,
          password: body.password,
          is_verified: false,
          code: body.data?.verification_code || ''
        });
        res.writeHead(200);
        return res.end(JSON.stringify({ user: { id, email: body.email } }));
      }
      if (url === '/rest/v1/rpc/resolve_login_identifier') {
        const ident = String(body.p_identifier || '').toLowerCase();
        const found = [...accounts.values()].find(
          (a) => a.username.toLowerCase() === ident || a.email.toLowerCase() === ident
        );
        res.writeHead(200);
        return res.end(
          JSON.stringify(
            found
              ? {
                  found: true,
                  id: found.id,
                  username: found.username,
                  email: found.email,
                  is_verified: found.is_verified
                }
              : { found: false }
          )
        );
      }
      if (url.startsWith('/auth/v1/token')) {
        const acct = accounts.get(String(body.email || '').toLowerCase());
        if (!acct || acct.password !== body.password) {
          res.writeHead(400);
          return res.end(
            JSON.stringify({
              error: 'invalid_grant',
              error_description: 'Invalid login credentials'
            })
          );
        }
        res.writeHead(200);
        return res.end(
          JSON.stringify({
            access_token: 'mock-jwt',
            refresh_token: 'mock-refresh',
            user: { id: acct.id }
          })
        );
      }
      if (url === '/auth/v1/resend') {
        res.writeHead(200);
        return res.end(JSON.stringify({}));
      }
      if (url === '/rest/v1/rpc/refresh_verification_code') {
        const acct = accounts.get(String(body.p_email || '').toLowerCase());
        if (!acct) {
          res.writeHead(200);
          return res.end(JSON.stringify({ success: false, error: 'Cuenta no encontrada.' }));
        }
        acct.code = body.p_new_code;
        res.writeHead(200);
        return res.end(JSON.stringify({ success: true }));
      }

      res.writeHead(404);
      res.end(JSON.stringify({ error: 'not_found' }));
    });

    await new Promise<void>((resolve) => mockSupabase.listen(0, '127.0.0.1', resolve));
    const supPort = (mockSupabase.address() as any).port;
    process.env.SUPABASE_URL = `http://127.0.0.1:${supPort}`;

    vi.resetModules();
    const { createHttpServer } = await import('../src/index');
    const appServer = createHttpServer();
    await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve));
    const appPort = (appServer.address() as any).port;
    const base = `http://127.0.0.1:${appPort}`;

    try {
      // 1. Register with unset email provider keys
      const regRes = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'canary_reg',
          email: 'canary@example.test',
          password: 'TestPassword123'
        })
      });
      const regJson = (await regRes.json()) as any;
      expect(regRes.status).toBe(200);
      expect(regJson.success).toBe(true);
      expect(regJson.emailDelivered).toBe(false);
      expect(regJson.verificationCode).toBeUndefined();
      expect('verificationCode' in regJson).toBe(false);

      // 2. Login with username and wrong password
      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'canary_reg',
          password: 'wrong_password_123'
        })
      });
      const loginJson = (await loginRes.json()) as any;
      expect(loginRes.status).toBe(401);
      expect(loginJson.success).toBe(false);
      expect(loginJson.verificationCode).toBeUndefined();
      expect(loginJson.email).toBeUndefined();
      expect(JSON.stringify(loginJson)).not.toContain('canary@example.test');

      // 3. Resend verification code
      const resendRes = await fetch(`${base}/api/auth/resend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'canary@example.test' })
      });
      const resendJson = (await resendRes.json()) as any;
      expect(resendRes.status).toBe(200);
      expect(resendJson.success).toBe(true);
      expect(resendJson.emailDelivered).toBe(false);
      expect(resendJson.verificationCode).toBeUndefined();
      expect('verificationCode' in resendJson).toBe(false);
    } finally {
      await new Promise<void>((resolve) => appServer.close(() => resolve()));
      await new Promise<void>((resolve) => mockSupabase.close(() => resolve()));
    }
  });
});
