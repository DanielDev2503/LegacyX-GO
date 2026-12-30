import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  userProfile,
  validateAccountUsername,
  AUTH_SESSION_STORAGE_KEY,
  PENDING_VERIFICATION_STORAGE_KEY
} from '../../src/ui/state/userProfile.svelte.js';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    }
  };
}

function jsonResponse(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Email OTP auth contract, sessionStorage persistence, single-provider resend, and username/SMTP parity', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    userProfile.logout();
    userProfile.authError = null;
    userProfile.authNotice = null;
    userProfile.gatekeeperTab = 'login';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects unverified login when server returns requiresVerification and reads verificationCode', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/login')) {
        return jsonResponse(
          {
            success: false,
            requiresVerification: true,
            email: 'pending@example.test',
            verificationCode: '654321',
            error: 'Debes verificar tu correo con el código de 6 dígitos antes de ingresar.'
          },
          401
        );
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const res = await userProfile.login('pending_user', 'SecretPass123');
    expect(res).toEqual({ ok: false, needsVerification: true });
    expect(userProfile.gatekeeperTab).toBe('verify');
    expect(userProfile.pendingVerificationEmail).toBe('pending@example.test');
    expect(userProfile.devVerificationCodeHint).toBe('654321');

    // Persisted in sessionStorage without password
    const storedRaw = sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();
    expect(storedRaw).not.toContain('SecretPass123');
    const parsed = JSON.parse(storedRaw!);
    expect(parsed.email).toBe('pending@example.test');
    expect(parsed.expiresAt).toBeGreaterThan(Date.now());
  });

  it('restores pending verification tab from sessionStorage on reload and ignores expired entries', () => {
    sessionStorage.setItem(
      PENDING_VERIFICATION_STORAGE_KEY,
      JSON.stringify({
        email: 'reload@example.test',
        expiresAt: Date.now() + 10 * 60 * 1000
      })
    );
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);

    userProfile.gatekeeperTab = 'login';
    userProfile.pendingVerificationEmail = '';
    userProfile.loadPersistedSession();

    expect(userProfile.gatekeeperTab).toBe('verify');
    expect(userProfile.pendingVerificationEmail).toBe('reload@example.test');

    // Expired timestamp should clear storage and stay on login
    userProfile.gatekeeperTab = 'login';
    userProfile.pendingVerificationEmail = '';
    sessionStorage.setItem(
      PENDING_VERIFICATION_STORAGE_KEY,
      JSON.stringify({
        email: 'expired@example.test',
        expiresAt: Date.now() - 1000
      })
    );

    userProfile.loadPersistedSession();
    expect(userProfile.gatekeeperTab).toBe('login');
    expect(userProfile.pendingVerificationEmail).toBe('');
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();
  });

  it('clears pending verification storage on logout, enterAsGuest, explicit clear, and verified login', async () => {
    const seedPending = () => {
      sessionStorage.setItem(
        PENDING_VERIFICATION_STORAGE_KEY,
        JSON.stringify({
          email: 'clearme@example.test',
          expiresAt: Date.now() + 10 * 60 * 1000
        })
      );
      userProfile.loadPersistedSession();
      expect(userProfile.gatekeeperTab).toBe('verify');
    };

    seedPending();
    userProfile.logout();
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();
    expect(userProfile.gatekeeperTab).toBe('login');

    seedPending();
    userProfile.enterAsGuest('Tester');
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();
    expect(userProfile.gatekeeperTab).toBe('login');

    seedPending();
    userProfile.clearPendingVerification(true);
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();
    expect(userProfile.gatekeeperTab).toBe('login');

    // Verified login via /api/auth/login clears pending verification
    seedPending();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/login')) {
        return jsonResponse({
          success: true,
          accessToken: 'header.eyJleHAiOjQ5OTk5OTk5OTl9.sig',
          refreshToken: 'ref-tok',
          profile: {
            id: 'uid-verified',
            username: 'Verified_Player',
            email: 'clearme@example.test',
            role: 'jugador',
            isVerified: true
          }
        });
      }
      return jsonResponse({ entries: [] });
    }) as typeof fetch;

    const loginRes = await userProfile.login('clearme@example.test', 'SecretPass123');
    expect(loginRes.ok).toBe(true);
    expect(userProfile.isAuthenticated).toBe(true);
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();
    expect(userProfile.gatekeeperTab).toBe('login');
  });

  it('switches to login tab with verified notice when verifyCode succeeds after reload without accessToken', async () => {
    sessionStorage.setItem(
      PENDING_VERIFICATION_STORAGE_KEY,
      JSON.stringify({
        email: 'postreload@example.test',
        expiresAt: Date.now() + 10 * 60 * 1000
      })
    );
    userProfile.loadPersistedSession();
    expect(userProfile.gatekeeperTab).toBe('verify');

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/verify')) {
        return jsonResponse({
          success: true,
          profile: {
            id: 'uid-1',
            username: 'PostReload_1',
            email: 'postreload@example.test',
            role: 'jugador',
            isVerified: true
          }
        });
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const res = await userProfile.verifyCode('postreload@example.test', '123456');
    expect(res.ok).toBe(true);
    expect(userProfile.isAuthenticated).toBe(false);
    expect(userProfile.gatekeeperTab).toBe('login');
    expect(userProfile.authNotice).toContain('verificada');
    expect(sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY)).toBeNull();

    // Confirm Gatekeeper.svelte guards LOBBY navigation with userProfile.isAuthenticated
    const gatekeeperSource = readFileSync(
      new URL('../../src/ui/screens/Gatekeeper.svelte', import.meta.url),
      'utf8'
    );
    expect(gatekeeperSource).toContain('if (res.ok && userProfile.isAuthenticated)');
    expect(gatekeeperSource).toContain('userProfile.clearPendingVerification()');
  });

  it('calls /api/auth/resend-code first without duplicate Supabase resend, and falls back to Supabase only when API is unhandled', async () => {
    userProfile.pendingVerificationEmail = 'resend@example.test';

    // 1. Server API handles /api/auth/resend-code -> must NOT call Supabase /auth/v1/resend
    const apiUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      apiUrls.push(url);
      if (url.includes('/api/auth/resend-code')) {
        return jsonResponse({ success: true, verificationCode: '222333' });
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const apiRes = await userProfile.resendCode();
    expect(apiRes.ok).toBe(true);
    expect(userProfile.devVerificationCodeHint).toBe('222333');
    expect(apiUrls.some((u) => u.includes('/api/auth/resend-code'))).toBe(true);
    expect(apiUrls.some((u) => u.includes('/auth/v1/resend'))).toBe(false);

    // 2. Server API returns non-JSON 404 (unhandled) -> falls back to Supabase /auth/v1/resend and propagates 429
    const fallbackUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      fallbackUrls.push(url);
      if (url.includes('/api/auth/resend-code')) {
        return new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
      if (url.includes('/auth/v1/resend')) {
        return jsonResponse({ msg: 'Rate limit exceeded' }, 429);
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const rateLimited = await userProfile.resendCode();
    expect(rateLimited.ok).toBe(false);
    expect(rateLimited.error).toContain('60 segundos');
    expect(fallbackUrls.some((u) => u.includes('/auth/v1/resend'))).toBe(true);
    expect(fallbackUrls.some((u) => u.includes('refresh_verification_code'))).toBe(false);
  });

  it('aligns validateAccountUsername with server regex and sanitizes SMTP errors in register fallback', async () => {
    expect(validateAccountUsername('Cyber_Pro99').valid).toBe(true);
    expect(validateAccountUsername('dot.name').valid).toBe(false);
    expect(validateAccountUsername('dash-name').valid).toBe(false);
    expect(validateAccountUsername('dot.name').error).toBe(
      'Usa únicamente letras, números o guion bajo (_).'
    );

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/register')) {
        return new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
      if (url.includes('/rest/v1/rpc/check_account_availability')) {
        return jsonResponse({ username_taken: false, email_taken: false });
      }
      if (url.includes('/auth/v1/signup')) {
        return jsonResponse({ msg: 'Error sending confirmation mail via SMTP' }, 500);
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const regRes = await userProfile.register('Valid_Name1', 'smtp@example.test', 'Password123!');
    expect(regRes.ok).toBe(false);
    expect(regRes.error).toBe(
      'No pudimos enviar el correo de verificación en este momento. Inténtalo nuevamente en unos minutos.'
    );
    expect(regRes.error).not.toMatch(/brevo|supabase|smtp|confirm email/i);
  });
});
