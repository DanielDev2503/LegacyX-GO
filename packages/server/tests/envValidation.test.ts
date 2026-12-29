import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/AuthService.js';
import { isPlaceholderEnvValue, validateServerEnv } from '../src/envValidation.js';

describe('Server startup environment validation', () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    MATCH_TOKEN_SECRET: process.env.MATCH_TOKEN_SECRET
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    vi.restoreAllMocks();
  });

  it('throws in production when required credentials are missing', () => {
    expect(() =>
      validateServerEnv({
        NODE_ENV: 'production'
      })
    ).toThrow(/SUPABASE_URL[\s\S]*SUPABASE_PUBLISHABLE_KEY[\s\S]*MATCH_TOKEN_SECRET/);
  });

  it('throws in production when placeholder values from .env.example are used', () => {
    expect(() =>
      validateServerEnv({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://your-project.supabase.co',
        SUPABASE_PUBLISHABLE_KEY: 'your_supabase_publishable_key',
        MATCH_TOKEN_SECRET: 'change_me_ranked_match_hmac_secret'
      })
    ).toThrow(/placeholder/);
  });

  it('accepts SUPABASE_ANON_KEY when SUPABASE_PUBLISHABLE_KEY is unset in production', () => {
    const result = validateServerEnv({
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://prod-project.supabase.co',
      SUPABASE_ANON_KEY: 'real_anon_key_value_123456',
      MATCH_TOKEN_SECRET: 'real_hmac_secret_value_1234567890'
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('production');
    expect(result.issues).toEqual([]);
  });

  it('logs clear guidance in development without throwing', () => {
    const warn = vi.fn();
    const result = validateServerEnv(
      {
        NODE_ENV: 'development'
      },
      { logger: { warn, error: vi.fn() } }
    );

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('development');
    expect(result.issues.length).toBe(3);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('.env.example');
  });

  it('stays non-blocking and quiet in test mode', () => {
    const warn = vi.fn();
    const result = validateServerEnv(
      {
        NODE_ENV: 'test'
      },
      { logger: { warn, error: vi.fn() } }
    );

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('test');
    expect(warn).not.toHaveBeenCalled();
  });

  it('rejects AuthService construction in production when Supabase credentials are missing', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_ANON_KEY;
    process.env.MATCH_TOKEN_SECRET = 'real_secret_value_123456';

    expect(() => new AuthService()).toThrow(/SUPABASE_URL[\s\S]*SUPABASE_PUBLISHABLE_KEY/);
  });

  it('detects common placeholder strings accurately', () => {
    expect(isPlaceholderEnvValue('https://your-project.supabase.co')).toBe(true);
    expect(isPlaceholderEnvValue('your_supabase_publishable_key')).toBe(true);
    expect(isPlaceholderEnvValue('change_me_ranked_match_hmac_secret')).toBe(true);
    expect(isPlaceholderEnvValue('https://realproject.supabase.co')).toBe(false);
  });
});
