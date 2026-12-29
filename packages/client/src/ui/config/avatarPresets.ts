import { CANONICAL_AVATAR_PRESETS } from '@legacyx/core';

export type AvatarPresetMotif =
  | 'striker'
  | 'keeper'
  | 'captain'
  | 'wing'
  | 'droid'
  | 'volt'
  | 'phantom'
  | 'hawk'
  | 'nova'
  | 'legend';

export interface AvatarPresetDef {
  id: string;
  name: string;
  description: string;
  accent: string;
  secondaryAccent: string;
  bgStart: string;
  bgEnd: string;
  badgeText: string;
  motif: AvatarPresetMotif;
}

interface AvatarPresetVisualMeta {
  secondaryAccent: string;
  bgStart: string;
  bgEnd: string;
  badgeText: string;
  motif: AvatarPresetMotif;
}

/**
 * Renderer-only SVG visual metadata keyed by canonical preset ID from @legacyx/core.
 * Decoupled from database schema columns so canonical names, descriptions, and accent
 * colors remain single-sourced in @legacyx/core.
 */
const AVATAR_PRESET_VISUALS: Record<string, AvatarPresetVisualMeta> = {
  preset_cyber_01: {
    secondaryAccent: '#38bdf8',
    bgStart: '#0c233a',
    bgEnd: '#050c17',
    badgeText: 'ST',
    motif: 'striker'
  },
  preset_cyber_02: {
    secondaryAccent: '#00e5ff',
    bgStart: '#0a291f',
    bgEnd: '#040f0c',
    badgeText: 'GK',
    motif: 'keeper'
  },
  preset_cyber_03: {
    secondaryAccent: '#f97316',
    bgStart: '#2d2107',
    bgEnd: '#0f0b03',
    badgeText: 'C',
    motif: 'captain'
  },
  preset_cyber_04: {
    secondaryAccent: '#fb923c',
    bgStart: '#2f0b17',
    bgEnd: '#100408',
    badgeText: 'LW',
    motif: 'wing'
  },
  preset_cyber_05: {
    secondaryAccent: '#a855f7',
    bgStart: '#0d223b',
    bgEnd: '#050c18',
    badgeText: '60',
    motif: 'droid'
  },
  preset_cyber_06: {
    secondaryAccent: '#00e5ff',
    bgStart: '#24113a',
    bgEnd: '#0c0516',
    badgeText: 'MC',
    motif: 'volt'
  },
  preset_cyber_07: {
    secondaryAccent: '#34d399',
    bgStart: '#082921',
    bgEnd: '#030f0c',
    badgeText: 'MX',
    motif: 'phantom'
  },
  preset_cyber_08: {
    secondaryAccent: '#facc15',
    bgStart: '#301606',
    bgEnd: '#110702',
    badgeText: 'AX',
    motif: 'hawk'
  },
  preset_cyber_09: {
    secondaryAccent: '#00e5ff',
    bgStart: '#0d1f45',
    bgEnd: '#040a18',
    badgeText: 'NV',
    motif: 'nova'
  },
  preset_cyber_10: {
    secondaryAccent: '#ffd700',
    bgStart: '#281f06',
    bgEnd: '#0d0a02',
    badgeText: 'LX',
    motif: 'legend'
  }
};

const FALLBACK_VISUAL: AvatarPresetVisualMeta = AVATAR_PRESET_VISUALS.preset_cyber_01!;

export const AVATAR_PRESETS: readonly AvatarPresetDef[] = CANONICAL_AVATAR_PRESETS.map((preset) => {
  const visual = AVATAR_PRESET_VISUALS[preset.id] ?? FALLBACK_VISUAL;
  return {
    id: preset.id,
    name: preset.name,
    description: preset.description,
    accent: preset.accentColor,
    secondaryAccent: visual.secondaryAccent,
    bgStart: visual.bgStart,
    bgEnd: visual.bgEnd,
    badgeText: visual.badgeText,
    motif: visual.motif
  };
});

const PRESET_MAP = new Map<string, AvatarPresetDef>(AVATAR_PRESETS.map((p) => [p.id, p]));

export function getAvatarPresetById(id?: string | null): AvatarPresetDef {
  if (id && PRESET_MAP.has(id)) {
    return PRESET_MAP.get(id)!;
  }
  return AVATAR_PRESETS[0]!;
}
