import type { GoalExplosionPhysicsType } from '../protocol/ControlMessages.js';
import type { AchievementId } from './progression.js';

export type CosmeticCategory =
  'avatar_preset' | 'frame' | 'tag' | 'ball' | 'turbo' | 'magnus' | 'goal_explosion' | 'pitch';

export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'event';

export type CosmeticUnlockSource =
  'free' | 'shop' | 'level' | 'achievement' | 'event' | 'story' | 'career';

export type CosmeticUnlockRequirement =
  | { readonly level: number }
  | { readonly prestige: number }
  | { readonly achievement: AchievementId }
  | { readonly event: string };

export interface CanonicalCosmeticItem {
  readonly id: string;
  readonly category: CosmeticCategory;
  readonly name: string;
  readonly description: string;
  readonly rarity: CosmeticRarity;
  readonly priceCoins: number;
  readonly unlockSource: CosmeticUnlockSource;
  readonly unlockRequirement: CosmeticUnlockRequirement | null;
  readonly accentColor: string;
  readonly secondaryColor?: string;
  readonly animated?: boolean;
  readonly tagLabel?: string;
  readonly explosionPhysics?: GoalExplosionPhysicsType;
  readonly ballSkin?: string;
  readonly pitchId?: string;
}

export interface CanonicalAvatarPreset extends CanonicalCosmeticItem {
  readonly category: 'avatar_preset';
  readonly rarity: 'common';
  readonly priceCoins: 0;
  readonly unlockSource: 'free';
  readonly unlockRequirement: null;
}

export const CANONICAL_AVATAR_PRESETS: readonly CanonicalAvatarPreset[] = [
  {
    id: 'preset_cyber_01',
    category: 'avatar_preset',
    name: 'Cyber Striker',
    description: 'Visor táctico Cyber-Pitch y retícula balística de delantero centro.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff'
  },
  {
    id: 'preset_cyber_02',
    category: 'avatar_preset',
    name: 'Neon Keeper',
    description: 'Escudo hexagonal blindado y guantelete electromagnético de portero.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#2ecc71'
  },
  {
    id: 'preset_cyber_03',
    category: 'avatar_preset',
    name: 'Golden Captain',
    description: 'Emblema real con corona trifoliada y brazalete solar de capitán.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#ffd700'
  },
  {
    id: 'preset_cyber_04',
    category: 'avatar_preset',
    name: 'Plasma Wing',
    description: 'Alerones supersónicos carmesí diseñados para desborde por banda.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#ff4757'
  },
  {
    id: 'preset_cyber_05',
    category: 'avatar_preset',
    name: 'Tactical Droid',
    description: 'Núcleo sintético neural con óptica dual y matriz de telemetría.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#38bdf8'
  },
  {
    id: 'preset_cyber_06',
    category: 'avatar_preset',
    name: 'Volt Midfielder',
    description: 'Bobina de arco violeta con nodos de alto voltaje en mediocampo.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#a855f7'
  },
  {
    id: 'preset_cyber_07',
    category: 'avatar_preset',
    name: 'Matrix Phantom',
    description: 'Silueta espectral esmeralda con visera sigilosa y estela binaria.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#10b981'
  },
  {
    id: 'preset_cyber_08',
    category: 'avatar_preset',
    name: 'Apex Hawk',
    description: 'Cresta rapaz ígnea con alas angulares de presión ofensiva.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#f97316'
  },
  {
    id: 'preset_cyber_09',
    category: 'avatar_preset',
    name: 'Nova Crest',
    description: 'Estrella binaria azul cobalto con anillos orbitales gravitacionales.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#3b82f6'
  },
  {
    id: 'preset_cyber_10',
    category: 'avatar_preset',
    name: 'Pitch Legend',
    description: 'Blasón conmemorativo dorado y laureles de campeonato absoluto.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#facc15'
  }
] as const;

export const CANONICAL_FRAME_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'frame_default',
    category: 'frame',
    name: 'Estándar Cyber',
    description: 'Marco base limpio del circuito Cyber-Pitch.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    animated: false
  },
  {
    id: 'frame_cyan_grid',
    category: 'frame',
    name: 'Malla Cian',
    description: 'Marco táctico geométrico de alto contraste.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 5 },
    accentColor: '#00e5ff',
    secondaryColor: '#0284c7',
    animated: false
  },
  {
    id: 'frame_neon_pulse',
    category: 'frame',
    name: 'Pulso Neón',
    description: 'Anillo esmeralda con pulso energético continuo.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 15 },
    accentColor: '#2ecc71',
    secondaryColor: '#00e5ff',
    animated: true
  },
  {
    id: 'frame_solar_flare',
    category: 'frame',
    name: 'Llamarada Solar',
    description: 'Marco incandescente forjado en finales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 30 },
    accentColor: '#f97316',
    secondaryColor: '#facc15',
    animated: true
  },
  {
    id: 'frame_gold_crest',
    category: 'frame',
    name: 'Corona Dorada',
    description: 'Emblema áureo para veteranos de élite.',
    rarity: 'legendary',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 50 },
    accentColor: '#ffd700',
    secondaryColor: '#f59e0b',
    animated: true
  },
  {
    id: 'frame_prestige_prism',
    category: 'frame',
    name: 'Prisma Prestigio',
    description: 'Halo cromático reservado al Prestigio 1+.',
    rarity: 'legendary',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { prestige: 1 },
    accentColor: '#a855f7',
    secondaryColor: '#00e5ff',
    animated: true
  },
  {
    id: 'frame_power_striker',
    category: 'frame',
    name: 'Artillero Letal',
    description: 'Anotar 25 goles oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_goals_25' },
    accentColor: '#ff4757',
    secondaryColor: '#fb7185',
    animated: true
  },
  {
    id: 'frame_curve_master',
    category: 'frame',
    name: 'Arquitecto Magnus',
    description: 'Registrar 15 asistencias oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_assists_15' },
    accentColor: '#38bdf8',
    secondaryColor: '#818cf8',
    animated: true
  },
  {
    id: 'frame_iron_wall',
    category: 'frame',
    name: 'Muralla de Hierro',
    description: 'Completar 50 atajadas oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_saves_50' },
    accentColor: '#22c55e',
    secondaryColor: '#10b981',
    animated: true
  },
  {
    id: 'frame_founder_beta',
    category: 'frame',
    name: 'Fundador Beta',
    description: 'Marco conmemorativo de la temporada inaugural.',
    rarity: 'event',
    priceCoins: 0,
    unlockSource: 'event',
    unlockRequirement: { event: 'beta_launch' },
    accentColor: '#facc15',
    secondaryColor: '#00e5ff',
    animated: true
  },
  {
    id: 'frame_emerald_circuit',
    category: 'frame',
    name: 'Circuito Esmeralda',
    description: 'Marco táctico verde esmeralda con esquinas activas.',
    rarity: 'rare',
    priceCoins: 220,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#10b981',
    secondaryColor: '#34d399',
    animated: true
  },
  {
    id: 'frame_crimson_blaze',
    category: 'frame',
    name: 'Llama Carmesí',
    description: 'Aro competitivo rojo plasma de alta intensidad.',
    rarity: 'epic',
    priceCoins: 380,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ef4444',
    secondaryColor: '#f97316',
    animated: true
  }
] as const;

export const CANONICAL_TAG_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'tag_novato',
    category: 'tag',
    name: 'Novato',
    description: 'Título inicial de debut en LegacyX-GO.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#94a3b8',
    tagLabel: 'Novato'
  },
  {
    id: 'tag_veterano',
    category: 'tag',
    name: 'Veterano',
    description: 'Alcanza Nivel 20.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 20 },
    accentColor: '#38bdf8',
    tagLabel: 'Veterano'
  },
  {
    id: 'tag_elite',
    category: 'tag',
    name: 'Élite',
    description: 'Alcanza Nivel 50.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { level: 50 },
    accentColor: '#c084fc',
    tagLabel: 'Élite'
  },
  {
    id: 'tag_leyenda',
    category: 'tag',
    name: 'Leyenda',
    description: 'Alcanza Prestigio 1.',
    rarity: 'legendary',
    priceCoins: 0,
    unlockSource: 'level',
    unlockRequirement: { prestige: 1 },
    accentColor: '#ffd700',
    tagLabel: 'Leyenda'
  },
  {
    id: 'tag_francotirador',
    category: 'tag',
    name: 'Francotirador',
    description: 'Logro: 25 goles oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_goals_25' },
    accentColor: '#fb7185',
    tagLabel: 'Francotirador'
  },
  {
    id: 'tag_mago_curva',
    category: 'tag',
    name: 'Mago de la Curva',
    description: 'Logro: 15 asistencias oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_assists_15' },
    accentColor: '#38bdf8',
    tagLabel: 'Mago de la Curva'
  },
  {
    id: 'tag_guante_oro',
    category: 'tag',
    name: 'Guante de Oro',
    description: 'Logro: 50 atajadas oficiales.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_saves_50' },
    accentColor: '#2ecc71',
    tagLabel: 'Guante de Oro'
  },
  {
    id: 'tag_imparable',
    category: 'tag',
    name: 'Imparable',
    description: 'Logro: 20 victorias oficiales.',
    rarity: 'legendary',
    priceCoins: 0,
    unlockSource: 'achievement',
    unlockRequirement: { achievement: 'ach_wins_20' },
    accentColor: '#ffd700',
    tagLabel: 'Imparable'
  },
  {
    id: 'tag_fundador_beta',
    category: 'tag',
    name: 'Fundador Beta',
    description: 'Emblema de temporada inaugural.',
    rarity: 'event',
    priceCoins: 0,
    unlockSource: 'event',
    unlockRequirement: { event: 'beta_launch' },
    accentColor: '#00e5ff',
    tagLabel: 'Fundador Beta'
  },
  {
    id: 'tag_estratega',
    category: 'tag',
    name: 'Estratega',
    description: 'Título de Tienda para organizadores de juego.',
    rarity: 'rare',
    priceCoins: 180,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#38bdf8',
    tagLabel: 'Estratega'
  },
  {
    id: 'tag_galactico',
    category: 'tag',
    name: 'Galáctico',
    description: 'Título legendario de la Tienda Legacy.',
    rarity: 'legendary',
    priceCoins: 450,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ffd700',
    tagLabel: 'Galáctico'
  }
] as const;

export const CANONICAL_TURBO_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'turbo_classic',
    category: 'turbo',
    name: 'Turbo Clásico',
    description: 'Estela cian estándar de propulsión.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff'
  },
  {
    id: 'turbo_lightning',
    category: 'turbo',
    name: 'Relámpago Plasma',
    description: 'Descargas eléctricas cian-violáceas al acelerar.',
    rarity: 'rare',
    priceCoins: 220,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#38bdf8',
    secondaryColor: '#a855f7'
  },
  {
    id: 'turbo_solar_fire',
    category: 'turbo',
    name: 'Fuego Solar',
    description: 'Propulsión de magma e incandescencia naranja.',
    rarity: 'rare',
    priceCoins: 260,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#f97316',
    secondaryColor: '#facc15'
  },
  {
    id: 'turbo_cyber_glitch',
    category: 'turbo',
    name: 'Cyber Glitch',
    description: 'Bloques digitales RGB y estela fragmentada.',
    rarity: 'epic',
    priceCoins: 380,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#22d3ee',
    secondaryColor: '#f43f5e'
  },
  {
    id: 'turbo_frost',
    category: 'turbo',
    name: 'Escarcha Ártica',
    description: 'Cristales hexagonales y bruma glacial.',
    rarity: 'epic',
    priceCoins: 360,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#bae6fd',
    secondaryColor: '#38bdf8'
  },
  {
    id: 'turbo_prismatic',
    category: 'turbo',
    name: 'Holográfico Prismático',
    description: 'Estela espectral multicolor de alta jerarquía.',
    rarity: 'legendary',
    priceCoins: 580,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#facc15',
    secondaryColor: '#ec4899'
  }
] as const;

export const CANONICAL_MAGNUS_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'magnus_cyan',
    category: 'magnus',
    name: 'Estela Cian',
    description: 'Estela luminosa estándar de efecto Magnus.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff'
  },
  {
    id: 'magnus_helix',
    category: 'magnus',
    name: 'Doble Hélice ADN',
    description: 'Doble onda trenzada sobre la trayectoria curva.',
    rarity: 'rare',
    priceCoins: 240,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    secondaryColor: '#2ecc71'
  },
  {
    id: 'magnus_arc_lightning',
    category: 'magnus',
    name: 'Rayo Curvo',
    description: 'Segmentos eléctricos dentados envolviendo el balón.',
    rarity: 'rare',
    priceCoins: 280,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#60a5fa',
    secondaryColor: '#fef08a'
  },
  {
    id: 'magnus_golden_comet',
    category: 'magnus',
    name: 'Cometa Dorado',
    description: 'Polvo estelar áureo y núcleo luminoso.',
    rarity: 'epic',
    priceCoins: 420,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ffd700',
    secondaryColor: '#fb923c'
  },
  {
    id: 'magnus_tactical_laser',
    category: 'magnus',
    name: 'Banda Táctica Láser',
    description: 'Cinta vectorial de precisión calibrada.',
    rarity: 'epic',
    priceCoins: 390,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ef4444',
    secondaryColor: '#fca5a5'
  },
  {
    id: 'magnus_violet_flame',
    category: 'magnus',
    name: 'Flama Violeta',
    description: 'Llamarada dragón púrpura y magenta.',
    rarity: 'legendary',
    priceCoins: 600,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#c084fc',
    secondaryColor: '#f43f5e'
  }
] as const;

export const CANONICAL_EXPLOSION_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'explosion_cyber_wave',
    category: 'goal_explosion',
    name: 'Onda Cyber',
    description: 'Onda expansiva radial estándar al anotar.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    explosionPhysics: 'radial_push'
  },
  {
    id: 'explosion_supernova',
    category: 'goal_explosion',
    name: 'Supernova Implosión',
    description: 'Atrae discos durante 1.5s y los expulsa en estallido radial.',
    rarity: 'legendary',
    priceCoins: 750,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#a855f7',
    secondaryColor: '#ffd700',
    explosionPhysics: 'black_hole'
  },
  {
    id: 'explosion_storm',
    category: 'goal_explosion',
    name: 'Tormenta Eléctrica',
    description: 'Relámpagos radiales y onda expansiva eléctrica.',
    rarity: 'epic',
    priceCoins: 480,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#38bdf8',
    secondaryColor: '#e0f2fe',
    explosionPhysics: 'radial_push'
  },
  {
    id: 'explosion_champion_confetti',
    category: 'goal_explosion',
    name: 'Confeti Campeón',
    description: 'Explosión festiva multicolor con impulso radial.',
    rarity: 'rare',
    priceCoins: 320,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ffd700',
    secondaryColor: '#2ecc71',
    explosionPhysics: 'radial_push'
  },
  {
    id: 'explosion_holo_emblem',
    category: 'goal_explosion',
    name: 'Emblema Sísmico',
    description: 'Doble pulso sísmico hexagonal espaciado.',
    rarity: 'legendary',
    priceCoins: 680,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    secondaryColor: '#38bdf8',
    explosionPhysics: 'seismic_pulse'
  },
  {
    id: 'explosion_pixel_shatter',
    category: 'goal_explosion',
    name: 'Píxel Shatter',
    description: 'Fragmentación retro en bloques voxelizados.',
    rarity: 'epic',
    priceCoins: 440,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#fb7185',
    secondaryColor: '#facc15',
    explosionPhysics: 'radial_push'
  }
] as const;

export const CANONICAL_BALL_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'ball_classic',
    category: 'ball',
    name: 'Clásico',
    description: 'Balón clásico LegacyX.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    ballSkin: 'classic'
  },
  {
    id: 'ball_retro',
    category: 'ball',
    name: 'Retro',
    description: 'Balón de cuero cosido clásico.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#92400e',
    ballSkin: 'retro'
  },
  {
    id: 'ball_neon',
    category: 'ball',
    name: 'Neón',
    description: 'Balón neón Cyber-Pitch.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#f97316',
    ballSkin: 'neon'
  },
  {
    id: 'ball_cyber',
    category: 'ball',
    name: 'Cyber',
    description: 'Balón circuito esmeralda.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#22c55e',
    ballSkin: 'cyber'
  },
  {
    id: 'ball_gold',
    category: 'ball',
    name: 'Oro',
    description: 'Balón dorado de campeonato.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#ffd700',
    ballSkin: 'gold'
  },
  {
    id: 'ball_solid',
    category: 'ball',
    name: 'Color Sólido',
    description: 'Balón minimalista personalizable.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#f8fafc',
    ballSkin: 'solid'
  },
  {
    id: 'ball_champions',
    category: 'ball',
    name: 'Champions Starball',
    description: 'Balón estelar europeo.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#3b82f6',
    ballSkin: 'champions'
  },
  {
    id: 'ball_wc2006',
    category: 'ball',
    name: 'Teamgeist 2006',
    description: 'Edición Alemania 2006.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#d4af37',
    ballSkin: 'wc2006'
  },
  {
    id: 'ball_wc2010',
    category: 'ball',
    name: 'Jabulani 2010',
    description: 'Edición Sudáfrica 2010.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#16a34a',
    ballSkin: 'wc2010'
  },
  {
    id: 'ball_wc2014',
    category: 'ball',
    name: 'Brazuca 2014',
    description: 'Edición Brasil 2014.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#0284c7',
    ballSkin: 'wc2014'
  },
  {
    id: 'ball_wc2018',
    category: 'ball',
    name: 'Telstar 2018',
    description: 'Edición Rusia 2018.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#94a3b8',
    ballSkin: 'wc2018'
  },
  {
    id: 'ball_wc2022',
    category: 'ball',
    name: 'Al Rihla 2022',
    description: 'Edición Catar 2022.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#e11d48',
    ballSkin: 'wc2022'
  },
  {
    id: 'ball_wc2026',
    category: 'ball',
    name: 'Trionda 2026',
    description: 'Edición Norteamérica 2026.',
    rarity: 'epic',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#2563eb',
    ballSkin: 'wc2026'
  },
  {
    id: 'ball_plasma_orb',
    category: 'ball',
    name: 'Orbe de Plasma',
    description: 'Esfera energética cian-púrpura de tienda.',
    rarity: 'rare',
    priceCoins: 260,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#a855f7',
    ballSkin: 'plasma_orb'
  },
  {
    id: 'ball_obsidian_pro',
    category: 'ball',
    name: 'Obsidiana Pro',
    description: 'Cuero negro mate con costuras doradas.',
    rarity: 'epic',
    priceCoins: 400,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ffd700',
    ballSkin: 'obsidian_pro'
  },
  {
    id: 'ball_solar_core',
    category: 'ball',
    name: 'Núcleo Solar',
    description: 'Bandas incandescentes de magma estelar.',
    rarity: 'epic',
    priceCoins: 420,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#f97316',
    ballSkin: 'solar_core'
  },
  {
    id: 'ball_prismatic_star',
    category: 'ball',
    name: 'Estrella Prismática',
    description: 'Geometría holográfica edición Tienda.',
    rarity: 'legendary',
    priceCoins: 620,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ec4899',
    ballSkin: 'prismatic_star'
  }
] as const;

export const CANONICAL_PITCH_CATALOG: readonly CanonicalCosmeticItem[] = [
  {
    id: 'pitch_cyber_default',
    category: 'pitch',
    name: 'Cyber-Pitch Clásico',
    description:
      'Superficie táctica nocturna con cuadrícula Cyber-Aero y marcaje holográfico cian.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#00e5ff',
    pitchId: 'pitch_cyber_default'
  },
  {
    id: 'pitch_botanical_garden',
    category: 'pitch',
    name: 'Jardín Botánico',
    description:
      'Césped diagonal esmeralda con arbustos en flor en las esquinas, matas silvestres y redes blancas.',
    rarity: 'rare',
    priceCoins: 0,
    unlockSource: 'free',
    unlockRequirement: null,
    accentColor: '#4ade80',
    secondaryColor: '#f9a8d4',
    pitchId: 'pitch_botanical_garden'
  },
  {
    id: 'pitch_urban_street',
    category: 'pitch',
    name: 'Cancha Callejera Urbana',
    description:
      'Asfalto urbano con alcantarillas metálicas, aceras de concreto, zonas pintadas y esténcil LX.',
    rarity: 'rare',
    priceCoins: 280,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#facc15',
    secondaryColor: '#38bdf8',
    pitchId: 'pitch_urban_street'
  },
  {
    id: 'pitch_world_stadium',
    category: 'pitch',
    name: 'Estadio Mundialista Pro',
    description:
      'Césped bicromático de campeonato, pista olímpica, vallas LED, banquillos y reflectores.',
    rarity: 'rare',
    priceCoins: 340,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#22c55e',
    secondaryColor: '#3b82f6',
    pitchId: 'pitch_world_stadium'
  },
  {
    id: 'pitch_arctic_ice',
    category: 'pitch',
    name: 'Palacio de Hielo Ártico',
    description:
      'Glaciar pulido con reflejos diagonales, mandala de copo central y cristales hexagonales.',
    rarity: 'epic',
    priceCoins: 440,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#7dd3fc',
    secondaryColor: '#e0f2fe',
    pitchId: 'pitch_arctic_ice'
  },
  {
    id: 'pitch_volcanic_magma',
    category: 'pitch',
    name: 'Arena Volcánica Magma',
    description:
      'Caldera de basalto oscuro con pozos de magma en esquinas, fisuras ardientes y trazos incandescentes.',
    rarity: 'epic',
    priceCoins: 480,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#f97316',
    secondaryColor: '#dc2626',
    pitchId: 'pitch_volcanic_magma'
  },
  {
    id: 'pitch_imperial_gold',
    category: 'pitch',
    name: 'Coliseo Dorado Imperial',
    description:
      'Mármol esmeralda-obsidiana con filigrana Art Déco áurea, corona de laurel y joyas en esquina.',
    rarity: 'legendary',
    priceCoins: 640,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#ffd700',
    secondaryColor: '#10b981',
    pitchId: 'pitch_imperial_gold'
  },
  {
    id: 'pitch_cosmic_galaxy',
    category: 'pitch',
    name: 'Galaxia Nebulosa Espacial',
    description:
      'Cancha astral suspendida en el vacío con nebulosas vibrantes, estrellas, constelaciones y planetas.',
    rarity: 'legendary',
    priceCoins: 720,
    unlockSource: 'shop',
    unlockRequirement: null,
    accentColor: '#c084fc',
    secondaryColor: '#38bdf8',
    pitchId: 'pitch_cosmic_galaxy'
  }
] as const;

export const CANONICAL_COSMETIC_CATALOG: readonly CanonicalCosmeticItem[] = [
  ...CANONICAL_AVATAR_PRESETS,
  ...CANONICAL_FRAME_CATALOG,
  ...CANONICAL_TAG_CATALOG,
  ...CANONICAL_TURBO_CATALOG,
  ...CANONICAL_MAGNUS_CATALOG,
  ...CANONICAL_EXPLOSION_CATALOG,
  ...CANONICAL_BALL_CATALOG,
  ...CANONICAL_PITCH_CATALOG
] as const;

export type DailyMissionMetric =
  'matches' | 'wins' | 'goals' | 'assists' | 'saves' | 'ranked_matches';

export interface DailyMissionTemplate {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly description: string;
  readonly metric: DailyMissionMetric;
  readonly targetValue: number;
  readonly rewardXp: number;
  readonly rewardCoins: number;
}

export const DAILY_MISSIONS_PER_DAY = 3;

export const DAILY_MISSION_POOL: readonly DailyMissionTemplate[] = [
  {
    id: 'dm_play_3',
    code: 'PLAY_3',
    title: 'Calentamiento en Cancha',
    description: 'Completa 3 partidos multijugador oficiales (>= 60s).',
    metric: 'matches',
    targetValue: 3,
    rewardXp: 140,
    rewardCoins: 60
  },
  {
    id: 'dm_win_2',
    code: 'WIN_2',
    title: 'Mentalidad Ganadora',
    description: 'Consigue 2 victorias en sala pública o Ranked.',
    metric: 'wins',
    targetValue: 2,
    rewardXp: 180,
    rewardCoins: 90
  },
  {
    id: 'dm_score_5',
    code: 'SCORE_5',
    title: 'Olfato Goleador',
    description: 'Anota 5 goles en partidos multijugador.',
    metric: 'goals',
    targetValue: 5,
    rewardXp: 160,
    rewardCoins: 80
  },
  {
    id: 'dm_assist_3',
    code: 'ASSIST_3',
    title: 'Visión de Juego',
    description: 'Registra 3 asistencias de gol.',
    metric: 'assists',
    targetValue: 3,
    rewardXp: 150,
    rewardCoins: 75
  },
  {
    id: 'dm_save_4',
    code: 'SAVE_4',
    title: 'Cerrojo bajo los Tres Palos',
    description: 'Realiza 4 atajadas en partidos oficiales.',
    metric: 'saves',
    targetValue: 4,
    rewardXp: 160,
    rewardCoins: 80
  },
  {
    id: 'dm_ranked_1',
    code: 'RANKED_1',
    title: 'Prueba Competitiva',
    description: 'Disputa 1 partido Clasificatorio (Ranked).',
    metric: 'ranked_matches',
    targetValue: 1,
    rewardXp: 200,
    rewardCoins: 110
  }
] as const;

const CANONICAL_COSMETIC_MAP = new Map<string, CanonicalCosmeticItem>(
  CANONICAL_COSMETIC_CATALOG.map((item) => [item.id, item])
);
const CANONICAL_EXPLOSION_MAP = new Map<string, CanonicalCosmeticItem>(
  CANONICAL_EXPLOSION_CATALOG.map((item) => [item.id, item])
);

export function getCanonicalCosmeticById(id?: string | null): CanonicalCosmeticItem | null {
  if (!id) return null;
  return CANONICAL_COSMETIC_MAP.get(id) ?? null;
}

export function getCanonicalExplosionPhysicsById(id?: string | null): GoalExplosionPhysicsType {
  if (id && CANONICAL_EXPLOSION_MAP.has(id)) {
    return CANONICAL_EXPLOSION_MAP.get(id)!.explosionPhysics ?? 'radial_push';
  }
  return 'radial_push';
}

export function getDailyMissionsForDate(dateUtc: string): DailyMissionTemplate[] {
  let hash = 0;
  for (let i = 0; i < dateUtc.length; i++) {
    hash = (hash * 31 + dateUtc.charCodeAt(i)) >>> 0;
  }
  const picked: DailyMissionTemplate[] = [];
  const pool = [...DAILY_MISSION_POOL];
  for (let i = 0; i < DAILY_MISSIONS_PER_DAY && pool.length > 0; i++) {
    const idx = (hash + i * 7) % pool.length;
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked;
}

export function getDailyMissionIdsForDate(dateUtc: string): string[] {
  return getDailyMissionsForDate(dateUtc).map((m) => m.id);
}
