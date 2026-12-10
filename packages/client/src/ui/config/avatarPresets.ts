export interface AvatarPresetDef {
  id: string;
  name: string;
  accent: string;
  bgStart: string;
  bgEnd: string;
  badgeText: string;
  motif: 'striker' | 'keeper' | 'captain' | 'wing' | 'droid' | 'volt' | 'phantom' | 'hawk' | 'nova' | 'legend';
}

export const AVATAR_PRESETS: readonly AvatarPresetDef[] = [
  {
    id: 'preset_cyber_01',
    name: 'Cyber Striker',
    accent: '#00e5ff',
    bgStart: '#0b1829',
    bgEnd: '#07101c',
    badgeText: 'ST',
    motif: 'striker'
  },
  {
    id: 'preset_cyber_02',
    name: 'Neon Keeper',
    accent: '#2ecc71',
    bgStart: '#0a1f18',
    bgEnd: '#06130f',
    badgeText: 'GK',
    motif: 'keeper'
  },
  {
    id: 'preset_cyber_03',
    name: 'Golden Captain',
    accent: '#ffd700',
    bgStart: '#231c08',
    bgEnd: '#120e04',
    badgeText: 'C',
    motif: 'captain'
  },
  {
    id: 'preset_cyber_04',
    name: 'Plasma Wing',
    accent: '#ff4757',
    bgStart: '#250c14',
    bgEnd: '#12060a',
    badgeText: 'LW',
    motif: 'wing'
  },
  {
    id: 'preset_cyber_05',
    name: 'Tactical Droid',
    accent: '#38bdf8',
    bgStart: '#0c1b2e',
    bgEnd: '#07101b',
    badgeText: '60',
    motif: 'droid'
  },
  {
    id: 'preset_cyber_06',
    name: 'Volt Midfielder',
    accent: '#a855f7',
    bgStart: '#1d102d',
    bgEnd: '#0e0717',
    badgeText: 'MC',
    motif: 'volt'
  },
  {
    id: 'preset_cyber_07',
    name: 'Matrix Phantom',
    accent: '#10b981',
    bgStart: '#081f1a',
    bgEnd: '#04110e',
    badgeText: 'MX',
    motif: 'phantom'
  },
  {
    id: 'preset_cyber_08',
    name: 'Apex Hawk',
    accent: '#f97316',
    bgStart: '#261308',
    bgEnd: '#140904',
    badgeText: 'AX',
    motif: 'hawk'
  },
  {
    id: 'preset_cyber_09',
    name: 'Nova Crest',
    accent: '#3b82f6',
    bgStart: '#0b1833',
    bgEnd: '#060d1c',
    badgeText: 'NV',
    motif: 'nova'
  },
  {
    id: 'preset_cyber_10',
    name: 'Pitch Legend',
    accent: '#facc15',
    bgStart: '#1b1709',
    bgEnd: '#0d0b05',
    badgeText: 'LX',
    motif: 'legend'
  }
] as const;

const PRESET_MAP = new Map<string, AvatarPresetDef>(AVATAR_PRESETS.map((p) => [p.id, p]));

export function getAvatarPresetById(id?: string | null): AvatarPresetDef {
  if (id && PRESET_MAP.has(id)) {
    return PRESET_MAP.get(id)!;
  }
  return AVATAR_PRESETS[0]!;
}
