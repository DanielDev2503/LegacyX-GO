import {
  ACHIEVEMENT_THRESHOLDS,
  CANONICAL_AVATAR_PRESETS,
  CANONICAL_BALL_CATALOG,
  CANONICAL_EXPLOSION_CATALOG,
  CANONICAL_FRAME_CATALOG,
  CANONICAL_MAGNUS_CATALOG,
  CANONICAL_PITCH_CATALOG,
  CANONICAL_TAG_CATALOG,
  CANONICAL_TURBO_CATALOG,
  getCanonicalExplosionPhysicsById,
  getDailyMissionsForDate,
  type CanonicalCosmeticItem,
  type CosmeticCategory,
  type CosmeticRarity,
  type CosmeticUnlockRequirement,
  type CosmeticUnlockSource,
  type DailyMissionTemplate
} from '@legacyx/core';
import { i18nState } from '../../i18n/locale.svelte.js';
import { interpolate } from '../../i18n/types.js';

export {
  getDailyMissionsForDate,
  type CosmeticCategory,
  type CosmeticRarity,
  type CosmeticUnlockSource,
  type DailyMissionTemplate
};

export interface CosmeticItemDef {
  id: string;
  category: CosmeticCategory;
  name: string;
  description: string;
  rarity: CosmeticRarity;
  priceCoins: number;
  unlockSource: CosmeticUnlockSource;
  requirementLabel?: string;
  accentColor: string;
  secondaryColor?: string;
  animated?: boolean;
  tagLabel?: string;
  explosionPhysics?: 'radial_push' | 'black_hole' | 'seismic_pulse';
  ballSkin?: string;
  author?: string;
}

export const RARITY_META: Record<
  CosmeticRarity,
  { label: string; color: string; bg: string; border: string }
> = {
  common: {
    label: 'Común',
    color: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.14)',
    border: 'rgba(148, 163, 184, 0.35)'
  },
  rare: {
    label: 'Raro',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.45)'
  },
  epic: {
    label: 'Épico',
    color: '#c084fc',
    bg: 'rgba(168, 85, 247, 0.16)',
    border: 'rgba(192, 132, 252, 0.5)'
  },
  legendary: {
    label: 'Legendario',
    color: '#ffd700',
    bg: 'rgba(255, 215, 0, 0.14)',
    border: 'rgba(255, 215, 0, 0.58)'
  },
  event: {
    label: 'Evento',
    color: '#00e5ff',
    bg: 'rgba(0, 229, 255, 0.15)',
    border: 'rgba(0, 229, 255, 0.55)'
  }
};

/**
 * Client-only cosmetic credits (decoupled from database schema columns).
 */
const COSMETIC_UI_AUTHORS: Readonly<Record<string, string>> = {
  pitch_botanical_garden: 'Paowet'
};

const ACHIEVEMENT_RULE_BY_ID: Readonly<
  Record<string, { stat: 'goals' | 'assists' | 'saves' | 'wins'; threshold: number }>
> = Object.fromEntries(
  ACHIEVEMENT_THRESHOLDS.map((rule) => [rule.id, { stat: rule.stat, threshold: rule.threshold }])
);

function formatRequirementLabel(req: CosmeticUnlockRequirement | null): string | undefined {
  if (!req) return undefined;
  const dict = i18nState.cosmetics;
  if ('level' in req) {
    return dict ? interpolate(dict.unlockLevel, { level: req.level }) : `Nivel ${req.level}`;
  }
  if ('prestige' in req) {
    return dict
      ? interpolate(dict.unlockPrestige, { prestige: req.prestige })
      : `Prestigio ${req.prestige}`;
  }
  if ('achievement' in req) {
    const rule = ACHIEVEMENT_RULE_BY_ID[req.achievement];
    if (!rule) return req.achievement;
    const tpl = dict
      ? rule.stat === 'goals'
        ? dict.unlockGoals
        : rule.stat === 'assists'
          ? dict.unlockAssists
          : rule.stat === 'saves'
            ? dict.unlockSaves
            : dict.unlockWins
      : `{count} ${rule.stat}`;
    return interpolate(tpl, { count: rule.threshold });
  }
  if ('event' in req) {
    return req.event === 'beta_launch' ? (dict?.unlockEventBeta ?? 'Evento Inaugural') : req.event;
  }
  return undefined;
}

function toClientCosmeticDef(item: CanonicalCosmeticItem): CosmeticItemDef {
  const author = COSMETIC_UI_AUTHORS[item.id];
  const base: CosmeticItemDef = {
    id: item.id,
    category: item.category,
    get name(): string {
      return i18nState.cosmetics?.items[item.id]?.name ?? item.name;
    },
    get description(): string {
      return i18nState.cosmetics?.items[item.id]?.description ?? item.description;
    },
    rarity: item.rarity,
    priceCoins: item.priceCoins,
    unlockSource: item.unlockSource,
    ...(item.unlockRequirement
      ? {
          get requirementLabel(): string | undefined {
            return formatRequirementLabel(item.unlockRequirement);
          }
        }
      : {}),
    accentColor: item.accentColor,
    ...(item.secondaryColor ? { secondaryColor: item.secondaryColor } : {}),
    ...(item.animated !== undefined ? { animated: item.animated } : {}),
    ...(item.tagLabel ? { tagLabel: item.tagLabel } : {}),
    ...(item.explosionPhysics ? { explosionPhysics: item.explosionPhysics } : {}),
    ...(item.ballSkin ? { ballSkin: item.ballSkin } : {}),
    ...(author ? { author } : {})
  };
  return base;
}

export const AVATAR_PRESET_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_AVATAR_PRESETS.map(toClientCosmeticDef);
export const FRAME_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_FRAME_CATALOG.map(toClientCosmeticDef);
export const TAG_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_TAG_CATALOG.map(toClientCosmeticDef);
export const TURBO_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_TURBO_CATALOG.map(toClientCosmeticDef);
export const MAGNUS_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_MAGNUS_CATALOG.map(toClientCosmeticDef);
export const EXPLOSION_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_EXPLOSION_CATALOG.map(toClientCosmeticDef);
export const BALL_SHOP_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_BALL_CATALOG.map(toClientCosmeticDef);
export const PITCH_CATALOG: readonly CosmeticItemDef[] =
  CANONICAL_PITCH_CATALOG.map(toClientCosmeticDef);

export const ALL_COSMETIC_CATALOG: readonly CosmeticItemDef[] = [
  ...AVATAR_PRESET_CATALOG,
  ...FRAME_CATALOG,
  ...TAG_CATALOG,
  ...TURBO_CATALOG,
  ...MAGNUS_CATALOG,
  ...EXPLOSION_CATALOG,
  ...BALL_SHOP_CATALOG,
  ...PITCH_CATALOG
];

const FRAME_MAP = new Map(FRAME_CATALOG.map((f) => [f.id, f]));
const TAG_MAP = new Map(TAG_CATALOG.map((t) => [t.id, t]));
const PITCH_MAP = new Map(PITCH_CATALOG.map((p) => [p.id, p]));

export function getFrameById(id?: string | null): CosmeticItemDef {
  if (id && FRAME_MAP.has(id)) return FRAME_MAP.get(id)!;
  return FRAME_CATALOG[0]!;
}

export function getTagById(id?: string | null): CosmeticItemDef | null {
  if (!id) return null;
  return TAG_MAP.get(id) ?? null;
}

export function getPitchById(id?: string | null): CosmeticItemDef {
  if (id && PITCH_MAP.has(id)) return PITCH_MAP.get(id)!;
  return PITCH_CATALOG[0]!;
}

export function getExplosionPhysicsById(
  id?: string | null
): 'radial_push' | 'black_hole' | 'seismic_pulse' {
  return getCanonicalExplosionPhysicsById(id);
}

export function getRarityMeta(rarity: CosmeticRarity) {
  const base = RARITY_META[rarity] ?? RARITY_META.common;
  const localizedLabel = i18nState.cosmetics?.rarities[rarity];
  return localizedLabel ? { ...base, label: localizedLabel } : base;
}
