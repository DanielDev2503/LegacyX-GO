import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_THRESHOLDS,
  AVATAR_UPLOAD_RULES,
  CANONICAL_AVATAR_PRESETS,
  CANONICAL_BALL_CATALOG,
  CANONICAL_COSMETIC_CATALOG,
  CANONICAL_EXPLOSION_CATALOG,
  CANONICAL_FRAME_CATALOG,
  CANONICAL_MAGNUS_CATALOG,
  CANONICAL_PITCH_CATALOG,
  CANONICAL_TAG_CATALOG,
  CANONICAL_TURBO_CATALOG,
  CASUAL_DAILY_CAPS,
  CLUB_CREATION_RULES,
  DAILY_MISSIONS_PER_DAY,
  DAILY_MISSION_POOL,
  ECONOMY_SYNC_MIGRATION_FILENAME,
  MATCH_REWARD_RULES,
  PROGRESSION_UNLOCK_RULES,
  XP_CURVE_RULES,
  generateEconomySyncSql,
  getDailyMissionIdsForDate,
  getDailyMissionsForDate
} from '../src/index';

const MIGRATION_PATH = resolve(
  __dirname,
  '../../../supabase/migrations',
  ECONOMY_SYNC_MIGRATION_FILENAME
);

/**
 * Mirrors the exact PostgreSQL BIGINT / 1-indexed array implementation in
 * public.get_daily_missions_for_date(p_date_utc DATE) to verify 100% parity.
 */
function simulatePlpgsqlDailyMissionsForDate(dateUtc: string): string[] {
  let hash = 0n;
  for (let i = 0; i < dateUtc.length; i++) {
    hash = (hash * 31n + BigInt(dateUtc.charCodeAt(i))) & 4294967295n;
  }
  let pool = DAILY_MISSION_POOL.map((m) => m.id);
  const picked: string[] = [];
  for (let step = 0; step < DAILY_MISSIONS_PER_DAY; step++) {
    const len = pool.length;
    if (len <= 0) break;
    const idx1Based = Number((hash + BigInt(step * 7)) % BigInt(len)) + 1;
    picked.push(pool[idx1Based - 1]!);
    pool = [...pool.slice(0, idx1Based - 1), ...pool.slice(idx1Based)];
  }
  return picked;
}

describe('Canonical Economy Catalog, Progression Rules & SQL Codegen Parity', () => {
  it('defines all canonical cosmetics, avatar presets, daily missions, and 15 unlock thresholds with unique IDs', () => {
    expect(CANONICAL_AVATAR_PRESETS).toHaveLength(10);
    expect(CANONICAL_FRAME_CATALOG).toHaveLength(12);
    expect(CANONICAL_TAG_CATALOG).toHaveLength(11);
    expect(CANONICAL_TURBO_CATALOG).toHaveLength(6);
    expect(CANONICAL_MAGNUS_CATALOG).toHaveLength(6);
    expect(CANONICAL_EXPLOSION_CATALOG).toHaveLength(6);
    expect(CANONICAL_BALL_CATALOG).toHaveLength(17);
    expect(CANONICAL_PITCH_CATALOG).toHaveLength(8);
    expect(CANONICAL_COSMETIC_CATALOG).toHaveLength(76);

    const uniqueIds = new Set(CANONICAL_COSMETIC_CATALOG.map((item) => item.id));
    expect(uniqueIds.size).toBe(CANONICAL_COSMETIC_CATALOG.length);

    expect(DAILY_MISSION_POOL).toHaveLength(6);
    expect(PROGRESSION_UNLOCK_RULES).toHaveLength(15);
    expect(ACHIEVEMENT_THRESHOLDS).toHaveLength(4);

    // Reconciled ball_solid and ball_champions
    const ballSolid = CANONICAL_BALL_CATALOG.find((b) => b.id === 'ball_solid');
    expect(ballSolid).toBeDefined();
    expect(ballSolid?.name).toBe('Color Sólido');
    expect(ballSolid?.ballSkin).toBe('solid');
    expect(ballSolid?.unlockSource).toBe('free');

    const ballChampions = CANONICAL_BALL_CATALOG.find((b) => b.id === 'ball_champions');
    expect(ballChampions?.name).toBe('Champions Starball');
    expect(ballChampions?.description).toBe('Balón estelar europeo.');

    // Per-preset distinct avatar descriptions
    const avatarDescriptions = new Set(CANONICAL_AVATAR_PRESETS.map((a) => a.description));
    expect(avatarDescriptions.size).toBe(10);
  });

  it('matches the committed SQL sync migration byte-for-byte with zero drift', () => {
    const committedSql = readFileSync(MIGRATION_PATH, 'utf8').replace(/\r\n/g, '\n');
    const generatedSql = generateEconomySyncSql();

    expect(committedSql).toBe(generatedSql);
    // Determinism check: repeated invocation produces identical output
    expect(generateEconomySyncSql()).toBe(generatedSql);
  });

  it('detects drift immediately if any catalog item or progression constant changes', () => {
    const committedSql = readFileSync(MIGRATION_PATH, 'utf8').replace(/\r\n/g, '\n');

    const mutatedCosmeticSql = generateEconomySyncSql({
      cosmetics: CANONICAL_COSMETIC_CATALOG.map((item) =>
        item.id === 'ball_plasma_orb' ? { ...item, priceCoins: item.priceCoins + 10 } : item
      )
    });
    expect(mutatedCosmeticSql).not.toBe(committedSql);

    const mutatedClubSql = generateEconomySyncSql({
      clubCreation: { ...CLUB_CREATION_RULES, costCoins: CLUB_CREATION_RULES.costCoins + 50 }
    });
    expect(mutatedClubSql).not.toBe(committedSql);

    const mutatedCapsSql = generateEconomySyncSql({
      casualDailyCaps: { ...CASUAL_DAILY_CAPS, maxXp: CASUAL_DAILY_CAPS.maxXp + 100 }
    });
    expect(mutatedCapsSql).not.toBe(committedSql);

    const mutatedXpSql = generateEconomySyncSql({
      xpCurve: { ...XP_CURVE_RULES, standardStepXp: XP_CURVE_RULES.standardStepXp + 5 }
    });
    expect(mutatedXpSql).not.toBe(committedSql);

    const mutatedAvatarSql = generateEconomySyncSql({
      avatarUpload: {
        ...AVATAR_UPLOAD_RULES,
        cooldownSeconds: AVATAR_UPLOAD_RULES.cooldownSeconds + 15
      }
    });
    expect(mutatedAvatarSql).not.toBe(committedSql);

    const mutatedMatchSql = generateEconomySyncSql({
      matchRewards: {
        ...MATCH_REWARD_RULES,
        minDurationSeconds: MATCH_REWARD_RULES.minDurationSeconds + 10
      }
    });
    expect(mutatedMatchSql).not.toBe(committedSql);
  });

  it('aligns daily mission UTC date selection identically between TypeScript and PL/pgSQL', () => {
    const sampleDates = [
      '2026-01-01',
      '2026-06-15',
      '2026-12-10',
      '2026-12-29',
      '2026-12-31',
      '2027-02-28',
      '2028-02-29',
      '2030-11-05'
    ];

    for (const dateUtc of sampleDates) {
      const tsIds = getDailyMissionIdsForDate(dateUtc);
      const sqlIds = simulatePlpgsqlDailyMissionsForDate(dateUtc);
      expect(tsIds).toHaveLength(DAILY_MISSIONS_PER_DAY);
      expect(new Set(tsIds).size).toBe(DAILY_MISSIONS_PER_DAY);
      expect(tsIds).toEqual(sqlIds);
      expect(getDailyMissionsForDate(dateUtc).map((m) => m.id)).toEqual(tsIds);
    }
  });

  it('preserves idempotency and zero-trust SECURITY DEFINER permissions in generated SQL', () => {
    const sql = generateEconomySyncSql();
    expect(sql).toContain('ON CONFLICT (id) DO UPDATE');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_daily_missions_for_date');
    expect(sql).toContain('AND id = ANY(v_today_mission_ids)');
    expect(sql).toContain(
      'IF NOT (p_mission_id = ANY(public.get_daily_missions_for_date(v_today)))'
    );
    expect(sql).toContain("SET search_path TO 'public', 'pg_temp'");
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.grant_match_progression');
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.grant_match_progression(text, text, integer, jsonb) TO service_role;'
    );
    expect(sql).toContain(
      "'^https://[a-z0-9-]+\\.supabase\\.co/storage/v1/object/public/avatars/'"
    );
    expect(sql).not.toContain('\\\\.supabase\\\\.co');
  });
});
