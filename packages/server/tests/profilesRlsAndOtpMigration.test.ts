import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261228120000_restrict_profiles_rls_hide_otp.sql'
);
const clientProfileStatePath = path.resolve(
  __dirname,
  '../../client/src/ui/state/userProfile.svelte.ts'
);

describe('public.profiles SELECT RLS hardening & OTP column revocation migration', () => {
  it('drops the public profiles SELECT policy and restricts SELECT to authenticated self-reads', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(
      /DROP POLICY IF EXISTS\s+"Perfiles públicos legibles por todos"\s+ON\s+public\.profiles\s*;/i
    );
    expect(sql).toMatch(
      /DROP POLICY IF EXISTS\s+"Perfiles públicos visibles para todos"\s+ON\s+public\.profiles\s*;/i
    );
    expect(sql).toMatch(
      /CREATE POLICY\s+"[^"]+"\s+ON\s+public\.profiles\s+FOR\s+SELECT\s+TO\s+authenticated\s+USING\s*\(\s*\(select\s+auth\.uid\(\)\)\s*=\s*id\s*\)\s*;/i
    );
  });

  it('revokes table-level SELECT and OTP column reads from PUBLIC, anon, and authenticated', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(
      /REVOKE\s+SELECT\s+ON\s+(?:TABLE\s+)?public\.profiles\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated\s*;/i
    );
    expect(sql).toMatch(
      /REVOKE\s+SELECT\s*\(\s*verification_code\s*,\s*code_expires_at\s*\)\s+ON\s+(?:TABLE\s+)?public\.profiles\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated\s*;/i
    );

    const grantMatch = sql.match(
      /GRANT\s+SELECT\s*\(([^)]+)\)\s+ON\s+(?:TABLE\s+)?public\.profiles\s+TO\s+authenticated\s*;/i
    );
    expect(grantMatch).not.toBeNull();
    const grantedColumns = grantMatch![1]
      .split(',')
      .map((col) => col.trim().toLowerCase())
      .filter(Boolean);

    expect(grantedColumns).toContain('id');
    expect(grantedColumns).toContain('username');
    expect(grantedColumns).toContain('display_name');
    expect(grantedColumns).toContain('email');
    expect(grantedColumns).toContain('role');
    expect(grantedColumns).toContain('is_verified');
    expect(grantedColumns).toContain('name_changed');
    expect(grantedColumns).not.toContain('verification_code');
    expect(grantedColumns).not.toContain('code_expires_at');

    // Never grant SELECT on public.profiles to anon
    expect(sql).not.toMatch(
      /GRANT\s+SELECT[^;]*ON\s+(?:TABLE\s+)?public\.profiles\s+TO\s+[^;]*\banon\b/i
    );
  });

  it('upgrades public leaderboard and rank summary RPCs to SECURITY DEFINER without leaking email or OTP fields', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    for (const fnName of [
      'get_leaderboard',
      'get_leaderboard_v2',
      'get_leaderboard_v3',
      'get_leaderboard_paged',
      'get_player_rank_summary',
      'get_player_rank_summary_v3'
    ]) {
      const fnRegex = new RegExp(
        `CREATE OR REPLACE FUNCTION\\s+public\\.${fnName}\\s*\\([\\s\\S]*?\\$function\\$;`,
        'i'
      );
      const match = sql.match(fnRegex);
      expect(match, `Expected function definition for public.${fnName}`).not.toBeNull();
      const fnSql = match![0];

      expect(fnSql).toMatch(/SECURITY DEFINER/i);
      expect(fnSql).not.toMatch(/SECURITY INVOKER/i);
      expect(fnSql).toMatch(/SET\s+search_path\s*=\s*public\s*,\s*pg_temp/i);
      expect(fnSql).not.toMatch(/\bemail\b/i);
      expect(fnSql).not.toMatch(/\bverification_code\b/i);
      expect(fnSql).not.toMatch(/\bcode_expires_at\b/i);
    }

    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_leaderboard\(text, integer\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_leaderboard_v2\(text, integer\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_leaderboard_v3\(text, text, text, integer\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_leaderboard_paged\(text, integer, integer\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_player_rank_summary\(uuid, text\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_player_rank_summary_v3\(uuid, text, text, text\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.check_account_availability\(text, text\) TO anon, authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.resolve_login_identifier\(text\) TO anon, authenticated;/i
    );

    // Ensure every 'inv_%' LIKE filter escapes the literal underscore
    expect(sql).not.toMatch(/NOT ILIKE\s+'inv_%'/i);
    expect(sql).toMatch(/NOT ILIKE\s+'inv\\_%'\s+ESCAPE\s+'\\'/i);
  });

  it('ensures client PostgREST reads on public.profiles do not use select=*', () => {
    const clientCode = fs.readFileSync(clientProfileStatePath, 'utf8');
    const corePostgrestPath = path.resolve(__dirname, '../../core/src/supabase/postgrest.ts');
    const corePostgrestCode = fs.readFileSync(corePostgrestPath, 'utf8');
    expect(clientCode).not.toMatch(/\/rest\/v1\/profiles\?[^\n]*select=\*/);
    expect(clientCode).toMatch(/fetchProfileRowWithFallback/);
    expect(corePostgrestCode).not.toMatch(/\/rest\/v1\/profiles\?[^\n]*select=\*/);
    expect(corePostgrestCode).toMatch(
      /id,username,display_name,email,role,is_verified,name_changed/
    );
    expect(corePostgrestCode).not.toMatch(/verification_code/);
  });
});
