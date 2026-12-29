export interface AvatarPresetDef {
  id: string;
  name: string;
  description: string;
  accent: string;
  secondaryAccent: string;
  bgStart: string;
  bgEnd: string;
  badgeText: string;
  motif:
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
}

export const AVATAR_PRESETS: readonly AvatarPresetDef[] = [
  {
    id: 'preset_cyber_01',
    name: 'Cyber Striker',
    description: 'Visor táctico Cyber-Pitch y retícula balística de delantero centro.',
    accent: '#00e5ff',
    secondaryAccent: '#38bdf8',
    bgStart: '#0c233a',
    bgEnd: '#050c17',
    badgeText: 'ST',
    motif: 'striker'
  },
  {
    id: 'preset_cyber_02',
    name: 'Neon Keeper',
    description: 'Escudo hexagonal blindado y guantelete electromagnético de portero.',
    accent: '#2ecc71',
    secondaryAccent: '#00e5ff',
    bgStart: '#0a291f',
    bgEnd: '#040f0c',
    badgeText: 'GK',
    motif: 'keeper'
  },
  {
    id: 'preset_cyber_03',
    name: 'Golden Captain',
    description: 'Emblema real con corona trifoliada y brazalete solar de capitán.',
    accent: '#ffd700',
    secondaryAccent: '#f97316',
    bgStart: '#2d2107',
    bgEnd: '#0f0b03',
    badgeText: 'C',
    motif: 'captain'
  },
  {
    id: 'preset_cyber_04',
    name: 'Plasma Wing',
    description: 'Alerones supersónicos carmesí diseñados para desborde por banda.',
    accent: '#ff4757',
    secondaryAccent: '#fb923c',
    bgStart: '#2f0b17',
    bgEnd: '#100408',
    badgeText: 'LW',
    motif: 'wing'
  },
  {
    id: 'preset_cyber_05',
    name: 'Tactical Droid',
    description: 'Núcleo sintético neural con óptica dual y matriz de telemetría.',
    accent: '#38bdf8',
    secondaryAccent: '#a855f7',
    bgStart: '#0d223b',
    bgEnd: '#050c18',
    badgeText: '60',
    motif: 'droid'
  },
  {
    id: 'preset_cyber_06',
    name: 'Volt Midfielder',
    description: 'Bobina de arco violeta con nodos de alto voltaje en mediocampo.',
    accent: '#a855f7',
    secondaryAccent: '#00e5ff',
    bgStart: '#24113a',
    bgEnd: '#0c0516',
    badgeText: 'MC',
    motif: 'volt'
  },
  {
    id: 'preset_cyber_07',
    name: 'Matrix Phantom',
    description: 'Silueta espectral esmeralda con visera sigilosa y estela binaria.',
    accent: '#10b981',
    secondaryAccent: '#34d399',
    bgStart: '#082921',
    bgEnd: '#030f0c',
    badgeText: 'MX',
    motif: 'phantom'
  },
  {
    id: 'preset_cyber_08',
    name: 'Apex Hawk',
    description: 'Cresta rapaz ígnea con alas angulares de presión ofensiva.',
    accent: '#f97316',
    secondaryAccent: '#facc15',
    bgStart: '#301606',
    bgEnd: '#110702',
    badgeText: 'AX',
    motif: 'hawk'
  },
  {
    id: 'preset_cyber_09',
    name: 'Nova Crest',
    description: 'Estrella binaria azul cobalto con anillos orbitales gravitacionales.',
    accent: '#3b82f6',
    secondaryAccent: '#00e5ff',
    bgStart: '#0d1f45',
    bgEnd: '#040a18',
    badgeText: 'NV',
    motif: 'nova'
  },
  {
    id: 'preset_cyber_10',
    name: 'Pitch Legend',
    description: 'Blasón conmemorativo dorado y laureles de campeonato absoluto.',
    accent: '#facc15',
    secondaryAccent: '#ffd700',
    bgStart: '#281f06',
    bgEnd: '#0d0a02',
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
