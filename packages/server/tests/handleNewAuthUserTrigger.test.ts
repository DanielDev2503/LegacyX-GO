import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261229120100_deduplicate_derived_usernames_trigger.sql'
);

describe('handle_new_auth_user trigger username deduplication migration', () => {
  it('replaces public.handle_new_auth_user() as SECURITY DEFINER with safe search_path', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.handle_new_auth_user\s*\(\s*\)/i);
    expect(sql).toMatch(/RETURNS\s+trigger/i);
    expect(sql).toMatch(/LANGUAGE\s+plpgsql/i);
    expect(sql).toMatch(/SECURITY DEFINER/i);
    expect(sql).toMatch(/SET\s+search_path\s+TO\s+'public',\s*'pg_temp'/i);
  });

  it('preserves username sanitization, inv_ exclusion, 3-char minimum, and VARCHAR(15) bounds', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Sanitization & derivation order
    expect(sql).toMatch(/NEW\.raw_user_meta_data->>'username'/);
    expect(sql).toMatch(/NEW\.raw_user_meta_data->>'preferred_username'/);
    expect(sql).toMatch(
      /SPLIT_PART\s*\(\s*COALESCE\s*\(\s*NEW\.email,\s*''\s*\)\s*,\s*'@',\s*1\s*\)/i
    );
    expect(sql).toMatch(/REGEXP_REPLACE\s*\([\s\S]*?'[^a-zA-Z0-9_]'/i);

    // inv_ guest prefix stripping and candidate guard
    expect(sql).toMatch(/WHILE\s+v_base_username\s+ILIKE\s+'inv_%'\s+LOOP/i);
    expect(sql).toMatch(/IF\s+v_candidate\s+ILIKE\s+'inv_%'/i);

    // 3-character minimum check
    expect(sql).toMatch(/LENGTH\s*\(\s*v_base_username\s*\)\s*<\s*3/i);

    // VARCHAR(15) bounds when trimming base string before appending suffix
    expect(sql).toMatch(/v_username\s+VARCHAR\(15\)/i);
    expect(sql).toMatch(
      /LEFT\s*\(\s*v_base_username\s*,\s*15\s*-\s*LENGTH\s*\(\s*v_suffix\s*\)\s*\)\s*\|\|\s*v_suffix/i
    );
    expect(sql).toMatch(/v_username\s*:=\s*LEFT\s*\(\s*v_candidate\s*,\s*15\s*\)/i);

    // 15-character usr_ + NEW.id hex fallback when bounded retries exhaust
    expect(sql).toMatch(/v_fallback_username\s+VARCHAR\(15\)/i);
    expect(sql).toMatch(/'usr_'\s*\|\|\s*SUBSTRING\s*\(\s*v_id_hex\s+FROM\s+1\s+FOR\s+11\s*\)/i);
  });

  it('checks LOWER(username) collisions excluding NEW.id and retries only username unique_violation errors', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Case-insensitive pre-check using idx_profiles_username_lower
    expect(sql).toMatch(
      /FROM\s+public\.profiles\s+p[\s\S]*?WHERE\s+LOWER\s*\(\s*p\.username\s*\)\s*=\s*LOWER\s*\(\s*v_candidate\s*\)[\s\S]*?AND\s+p\.id\s*<>\s*NEW\.id/i
    );

    // Bounded retry loop with unique_violation handling and CONSTRAINT_NAME inspection
    expect(sql).toMatch(/v_max_attempts\s+CONSTANT\s+INTEGER\s*:=\s*\d+/i);
    expect(sql).toMatch(/WHEN\s+unique_violation\s+THEN/i);
    expect(sql).toMatch(/GET\s+STACKED\s+DIAGNOSTICS\s+v_constraint_name\s*=\s*CONSTRAINT_NAME/i);
    expect(sql).toMatch(/profiles_username_key/i);
    expect(sql).toMatch(/v_constraint_name\s+NOT\s+ILIKE\s+'%username%'/i);
    expect(sql).toMatch(/RAISE\s*;/i);
    expect(sql).toMatch(/IF\s+v_attempt\s*>=\s*v_max_attempts\s+THEN[\s\S]*?RAISE\s*;/i);
  });

  it('preserves display_name derivation, OAuth auto-verification, ON CONFLICT (id) update, and ranking seeding', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // display_name falls back to final deduplicated v_username, truncated to 20 chars
    expect(sql).toMatch(
      /v_display_name\s*:=\s*LEFT\s*\(\s*COALESCE\s*\(\s*NULLIF\s*\(\s*TRIM\s*\(\s*NEW\.raw_user_meta_data->>'display_name'\s*\),\s*''\s*\),\s*NULLIF\s*\(\s*TRIM\s*\(\s*NEW\.raw_user_meta_data->>'full_name'\s*\),\s*''\s*\),\s*v_username\s*\)\s*,\s*20\s*\)/i
    );

    // OAuth / confirmed_at auto-verification
    expect(sql).toMatch(
      /IF\s+v_provider\s*!=\s*'email'\s+OR\s+NEW\.email_confirmed_at\s+IS\s+NOT\s+NULL\s+THEN/i
    );

    // ON CONFLICT (id) DO UPDATE preserving placeholder upgrade behavior
    expect(sql).toMatch(/ON\s+CONFLICT\s*\(\s*id\s*\)\s+DO\s+UPDATE/i);
    expect(sql).toMatch(/public\.profiles\.username\s+ILIKE\s+'usr\\_\%'\s+ESCAPE\s+'\\'/i);

    // player_rankings seeding
    expect(sql).toMatch(/INSERT\s+INTO\s+public\.player_rankings\s*\(\s*player_id\s*,\s*elo\s*\)/i);
    expect(sql).toMatch(/ON\s+CONFLICT\s*\(\s*player_id\s*\)\s+DO\s+NOTHING/i);
  });
});
