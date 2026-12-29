import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_COSMETIC_CATALOG,
  CLUB_CREATION_COST_COINS as CORE_CLUB_COST,
  CLUB_CREATION_MIN_LEVEL as CORE_CLUB_MIN_LEVEL,
  ECONOMY_SYNC_MIGRATION_FILENAME,
  generateEconomySyncSql
} from '@legacyx/core';
import {
  AVATAR_MAX_BYTES,
  AVATAR_UPLOAD_COOLDOWN_MS,
  AVATAR_UPLOAD_MIN_LEVEL,
  CASUAL_DAILY_CAPS,
  applyCasualDailyCap,
  canUploadCustomAvatar,
  computeLevelProgress,
  computeMatchRewards,
  evaluateNewUnlocks,
  xpRequiredForLevel
} from '../../src/ui/utils/progression.js';
import { AVATAR_PRESETS, getAvatarPresetById } from '../../src/ui/config/avatarPresets.js';
import {
  ALL_COSMETIC_CATALOG,
  AVATAR_PRESET_CATALOG,
  BALL_SHOP_CATALOG,
  FRAME_CATALOG,
  TAG_CATALOG,
  getDailyMissionsForDate,
  getFrameById,
  getTagById
} from '../../src/ui/config/cosmeticsCatalog.js';
import {
  CLUB_CREATION_COST_COINS,
  CLUB_CREATION_MIN_LEVEL
} from '../../src/ui/state/ClubStore.svelte.js';

describe('Phase 1 Progression, XP Curve, Daily Caps, Unlocks & Cosmetics', () => {
  it('uses a fast XP curve for levels 1-10 and progressive scaling up to 100 with prestige rollover', () => {
    expect(xpRequiredForLevel(1)).toBe(100);
    expect(xpRequiredForLevel(10)).toBe(640);
    expect(xpRequiredForLevel(11)).toBeGreaterThan(xpRequiredForLevel(10));
    expect(xpRequiredForLevel(100)).toBeGreaterThan(xpRequiredForLevel(50));

    const start = computeLevelProgress(0);
    expect(start.level).toBe(1);
    expect(start.prestige).toBe(0);
    expect(start.xpInLevel).toBe(0);

    const lv2 = computeLevelProgress(120);
    expect(lv2.level).toBe(2);
    expect(lv2.xpInLevel).toBe(20);

    // Sum total XP required for 100 levels (1..100) -> rolls into Prestige 1 Lv 1
    let fullPrestigeXp = 0;
    for (let lv = 1; lv <= 100; lv++) {
      fullPrestigeXp += xpRequiredForLevel(lv);
    }
    const p1 = computeLevelProgress(fullPrestigeXp + 50);
    expect(p1.prestige).toBe(1);
    expect(p1.level).toBe(1);
    expect(p1.xpInLevel).toBe(50);
  });

  it('grants higher rewards in Ranked than Casual and returns 0 below 60s anti-AFK threshold', () => {
    const shortMatch = computeMatchRewards({
      mode: 'casual',
      durationSeconds: 45,
      won: true,
      draw: false,
      goals: 4,
      assists: 1,
      saves: 2,
      isMvp: true
    });
    expect(shortMatch).toEqual({ xp: 0, coins: 0 });

    const casual = computeMatchRewards({
      mode: 'casual',
      durationSeconds: 180,
      won: true,
      draw: false,
      goals: 2,
      assists: 1,
      saves: 1,
      isMvp: false
    });
    const ranked = computeMatchRewards({
      mode: 'ranked',
      durationSeconds: 180,
      won: true,
      draw: false,
      goals: 2,
      assists: 1,
      saves: 1,
      isMvp: false
    });
    expect(ranked.xp).toBeGreaterThan(casual.xp);
    expect(ranked.coins).toBeGreaterThan(casual.coins);
  });

  it('enforces Casual UTC daily XP/Coin/Match caps cleanly', () => {
    const partial = applyCasualDailyCap(
      { xp: 100, coins: 50 },
      { xpEarned: 550, coinsEarned: 230, matchesRewarded: 5 }
    );
    expect(partial.xp).toBe(50);
    expect(partial.coins).toBe(20);
    expect(partial.capped).toBe(true);

    const maxedMatches = applyCasualDailyCap(
      { xp: 100, coins: 50 },
      { xpEarned: 0, coinsEarned: 0, matchesRewarded: CASUAL_DAILY_CAPS.maxMatches }
    );
    expect(maxedMatches).toEqual({ xp: 0, coins: 0, capped: true });
  });

  it('unlocks level, prestige, and achievement frames/tags idempotently', () => {
    const first = evaluateNewUnlocks(
      { goals: 25, assists: 15, saves: 50, wins: 20 },
      50,
      1,
      new Set(['frame_cyan_grid'])
    );
    expect(first).not.toContain('frame_cyan_grid');
    expect(first).toContain('frame_gold_crest');
    expect(first).toContain('tag_elite');
    expect(first).toContain('frame_prestige_prism');
    expect(first).toContain('tag_leyenda');
    expect(first).toContain('frame_power_striker');
    expect(first).toContain('tag_francotirador');
    expect(first).toContain('frame_curve_master');
    expect(first).toContain('tag_mago_curva');
    expect(first).toContain('frame_iron_wall');
    expect(first).toContain('tag_guante_oro');
    expect(first).toContain('tag_imparable');
  });

  it('gates custom PFP upload by verified account, level >= 3, and 24h cooldown', () => {
    expect(AVATAR_MAX_BYTES).toBe(153_600);
    expect(AVATAR_UPLOAD_MIN_LEVEL).toBe(3);

    expect(canUploadCustomAvatar({ isGuest: true, isVerified: false, level: 10 }).allowed).toBe(
      false
    );

    expect(
      canUploadCustomAvatar({ isGuest: false, isVerified: true, level: 2, prestige: 0 }).allowed
    ).toBe(false);

    const now = Date.now();
    const recentIso = new Date(now - 5 * 1000).toISOString();
    expect(
      canUploadCustomAvatar({
        isGuest: false,
        isVerified: true,
        level: 5,
        avatarUpdatedAt: recentIso,
        nowMs: now
      }).allowed
    ).toBe(false);

    const oldIso = new Date(now - AVATAR_UPLOAD_COOLDOWN_MS - 1000).toISOString();
    expect(
      canUploadCustomAvatar({
        isGuest: false,
        isVerified: true,
        level: 3,
        avatarUpdatedAt: oldIso,
        nowMs: now
      }).allowed
    ).toBe(true);
  });

  it('provides preset SVG avatars, frames, tags, and deterministic 3 daily missions per UTC date', () => {
    expect(AVATAR_PRESETS.length).toBeGreaterThanOrEqual(8);
    const preset = getAvatarPresetById('preset_cyber_01');
    expect(preset.id).toBe('preset_cyber_01');
    expect(preset.badgeText).toBe('ST');
    expect(FRAME_CATALOG.length).toBeGreaterThanOrEqual(5);
    expect(TAG_CATALOG.length).toBeGreaterThanOrEqual(6);
    expect(getFrameById('frame_default').id).toBe('frame_default');
    expect(getTagById('tag_novato')?.tagLabel).toBe('Novato');

    const dayA1 = getDailyMissionsForDate('2026-12-10');
    const dayA2 = getDailyMissionsForDate('2026-12-10');
    expect(dayA1).toHaveLength(3);
    expect(dayA1.map((m) => m.id)).toEqual(dayA2.map((m) => m.id));
  });

  it('keeps client catalog, avatar presets, and ClubStore gates 100% aligned with @legacyx/core and generated SQL', () => {
    expect(ALL_COSMETIC_CATALOG).toHaveLength(CANONICAL_COSMETIC_CATALOG.length);
    expect(AVATAR_PRESET_CATALOG).toHaveLength(10);
    expect(new Set(AVATAR_PRESET_CATALOG.map((a) => a.description)).size).toBe(10);
    expect(BALL_SHOP_CATALOG.some((b) => b.id === 'ball_solid')).toBe(true);
    expect(BALL_SHOP_CATALOG.find((b) => b.id === 'ball_champions')?.name).toBe(
      'Champions Starball'
    );

    for (const canonical of CANONICAL_COSMETIC_CATALOG) {
      const clientItem = ALL_COSMETIC_CATALOG.find((c) => c.id === canonical.id);
      expect(clientItem, `Missing canonical item in client catalog: ${canonical.id}`).toBeDefined();
      expect(clientItem?.name).toBe(canonical.name);
      expect(clientItem?.description).toBe(canonical.description);
      expect(clientItem?.priceCoins).toBe(canonical.priceCoins);
      expect(clientItem?.rarity).toBe(canonical.rarity);
      expect(clientItem?.unlockSource).toBe(canonical.unlockSource);
    }

    expect(CLUB_CREATION_COST_COINS).toBe(CORE_CLUB_COST);
    expect(CLUB_CREATION_MIN_LEVEL).toBe(CORE_CLUB_MIN_LEVEL);

    const migrationPath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../supabase/migrations',
      ECONOMY_SYNC_MIGRATION_FILENAME
    );
    const committedSql = readFileSync(migrationPath, 'utf8').replace(/\r\n/g, '\n');
    expect(committedSql).toBe(generateEconomySyncSql());
  });
});
