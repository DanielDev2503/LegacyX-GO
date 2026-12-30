import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ATTRIBUTION_MAX_LENGTH, sanitizeProfileAttribution } from '@legacyx/core';
import { AuthService } from '../src/auth/AuthService';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261231120000_profile_first_touch_attribution.sql'
);

describe('Profile attribution sanitization, AuthService integration, and Supabase migration', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('sanitizes attribution strings, enforces 100-char max length, and drops PII/tokens/injection chars', () => {
    const oversized = 'a'.repeat(180);
    const cleaned = sanitizeProfileAttribution({
      utm_source: `  discord<script>alert(1)</script>  `,
      utm_medium: oversized,
      utm_campaign: 'user@example.com',
      referrer_host: 'https://WWW.Google.COM/search?q=legacyx&access_token=xyz',
      landing_path: '/play?room=123#access_token=secret',
      invite_source: 'access_token=should_drop'
    });

    expect(cleaned.utm_source).toBe('discordscriptalert1/script');
    expect(cleaned.utm_medium).toHaveLength(ATTRIBUTION_MAX_LENGTH);
    expect(cleaned.utm_campaign).toBeUndefined();
    expect(cleaned.referrer_host).toBeUndefined();
    expect(cleaned.landing_path).toBeUndefined();
    expect(cleaned.invite_source).toBeUndefined();

    const validCleaned = sanitizeProfileAttribution({
      utm_source: 'discord',
      utm_medium: 'social',
      utm_campaign: 'launch_2026',
      referrer_host: 'https://Discord.com/invite/abc',
      landing_path: '/como-jugar?utm_source=discord',
      ref: 'room_friend_01'
    });

    expect(validCleaned).toEqual({
      utm_source: 'discord',
      utm_medium: 'social',
      utm_campaign: 'launch_2026',
      referrer_host: 'discord.com',
      landing_path: '/como-jugar',
      invite_source: 'room_friend_01'
    });
  });

  it('forwards sanitized attribution fields in AuthService.register to Supabase /auth/v1/signup', async () => {
    let signupPayload: Record<string, any> | null = null;
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/rest/v1/rpc/check_account_availability')) {
        const body = { username_taken: false, email_taken: false };
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(body),
          json: async () => body
        };
      }
      if (url.includes('/auth/v1/signup')) {
        signupPayload = JSON.parse(String(init?.body || '{}'));
        const body = { user: { id: 'user-attr-1' } };
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(body),
          json: async () => body
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => '{}',
        json: async () => ({})
      };
    }) as any;

    const svc = new AuthService();
    const res = await svc.register({
      username: 'Striker99',
      email: 'striker99@example.com',
      password: 'Password123!',
      attribution: {
        utm_source: 'discord',
        utm_medium: 'community',
        utm_campaign: 'launch;DROP TABLE profiles;',
        referrer_host: 'https://discord.com/channels/1',
        landing_path: '/?utm_source=discord',
        invite_source: 'room_invite',
        access_token: 'must_not_be_forwarded'
      }
    });

    expect(res.success).toBe(true);
    expect(signupPayload).not.toBeNull();
    expect(signupPayload!.data).toMatchObject({
      username: 'Striker99',
      display_name: 'Striker99',
      utm_source: 'discord',
      utm_medium: 'community',
      utm_campaign: 'launchDROP TABLE profiles',
      referrer_host: 'discord.com',
      landing_path: '/',
      invite_source: 'room_invite'
    });
    expect(signupPayload!.data.access_token).toBeUndefined();
  });

  it('calls set_profile_attribution_once RPC with sanitized payload in AuthService.saveProfileAttribution and no-ops when empty', async () => {
    const rpcCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      rpcCalls.push({ url, body: JSON.parse(String(init?.body || '{}')) });
      return {
        ok: true,
        status: 200,
        text: async () => 'true',
        json: async () => true
      };
    }) as any;

    const svc = new AuthService();

    // Missing token rejected
    const noToken = await svc.saveProfileAttribution({
      accessToken: '',
      attribution: { utm_source: 'discord' }
    });
    expect(noToken.success).toBe(false);

    // Empty/invalid attribution is a clean no-op without calling Supabase
    const emptyRes = await svc.saveProfileAttribution({
      accessToken: 'jwt-valid',
      attribution: { utm_source: 'user@example.com' }
    });
    expect(emptyRes).toEqual({ success: true, updated: false });
    expect(rpcCalls).toHaveLength(0);

    // Valid attribution invokes write-once RPC
    const saved = await svc.saveProfileAttribution({
      accessToken: 'jwt-valid',
      attribution: {
        utm_source: 'google',
        utm_medium: 'organic',
        utm_campaign: 'seo_guide',
        referrer_host: 'https://www.google.com/search',
        landing_path: '/juegos-como-haxball',
        ref: 'guide_cta'
      }
    });
    expect(saved).toEqual({ success: true, updated: true });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]!.url).toContain('/rest/v1/rpc/set_profile_attribution_once');
    expect(rpcCalls[0]!.body).toEqual({
      p_utm_source: 'google',
      p_utm_medium: 'organic',
      p_utm_campaign: 'seo_guide',
      p_referrer_host: 'www.google.com',
      p_landing_path: '/juegos-como-haxball',
      p_invite_source: 'guide_cta'
    });
  });

  it('defines nullable attribution columns, updated handle_new_auth_user trigger, and write-once RPC in Supabase migration', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    for (const col of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'referrer_host',
      'landing_path',
      'invite_source'
    ]) {
      expect(sql).toMatch(
        new RegExp(`ADD COLUMN IF NOT EXISTS\\s+${col}\\s+VARCHAR\\(100\\)`, 'i')
      );
      expect(sql).toMatch(
        new RegExp(
          `${col}\\s*=\\s*COALESCE\\(public\\.profiles\\.${col},\\s*EXCLUDED\\.${col}\\)`,
          'i'
        )
      );
    }

    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.handle_new_auth_user\s*\(\s*\)/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.set_profile_attribution_once\s*\(/i);
    expect(sql).toMatch(/SECURITY DEFINER/i);
    expect(sql).toMatch(/SET\s+search_path\s+TO\s+'public',\s*'pg_temp'/i);
    expect(sql).toMatch(/AND\s+utm_source\s+IS\s+NULL/i);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.set_profile_attribution_once[\s\S]*TO authenticated;/i
    );
  });
});
