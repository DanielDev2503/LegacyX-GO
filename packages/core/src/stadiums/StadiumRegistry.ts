import { Stadium, StadiumOptions, StadiumBallPhysics, StadiumPlayerPhysics } from './Stadium.js';
import { defaultStadium } from '../game/GameConfig.js';

export type StadiumId =
  | 'individual'
  | 'small'
  | 'classic'
  | 'medium'
  | 'mediano'
  | 'big'
  | '7v7'
  | '11v11'
  | 'profesional'
  | 'mundialista'
  | '1v1'
  | '2v2'
  | '3v3'
  | '4v4'
  | 'Individual'
  | 'Pequeño'
  | 'Mediano'
  | 'Grande'
  | 'Profesional'
  | 'Mundialista'
  | 'Individual (1v1)'
  | 'Pequeño (2v2)'
  | 'Mediano (3v3)'
  | 'Grande (4v4)'
  | 'Profesional (7v7)'
  | 'Mundialista (11v11)'
  | 'Estadio 7v7'
  | 'Estadio 11v11'
  | 'AF 3v3 Official'
  | 'af3v3'
  | 'AF 3v3'
  | 'Classic Stadium'
  | 'Big Stadium'
  | 'Small Arena';

export interface StadiumPreset {
  id: StadiumId;
  name: string;
  description: string;
  width: number;
  height: number;
  goalSize: number;
  goalWidth: number;
  goalDepth: number;
  runOff: number;
  spawnDistance?: number;
  kickOffRadius?: number;
  bgColor?: string;
  postRadius?: number;
  postColor?: string;
  ballPhysics?: StadiumBallPhysics;
  playerPhysics?: StadiumPlayerPhysics;
  leftGoalPos?: { p0: { x: number; y: number }; p1: { x: number; y: number } };
  rightGoalPos?: { p0: { x: number; y: number }; p1: { x: number; y: number } };
}

export const STADIUM_INDIVIDUAL: StadiumPreset = {
  id: 'individual',
  name: 'Individual (1v1)',
  description: '800x380 - Arcos 162 (1v1) by Yami',
  width: 800,
  height: 380,
  goalSize: 162,
  goalWidth: 162,
  goalDepth: 35,
  runOff: 45,
  spawnDistance: 240,
  kickOffRadius: 70,
  bgColor: '#1D2431',
  postRadius: 8,
  postColor: '#ffffff'
};

export const STADIUM_SMALL: StadiumPreset = {
  id: 'small',
  name: 'Pequeño (2v2)',
  description: '1000x460 - Arcos 176 (2v2) by Yami',
  width: 1000,
  height: 460,
  goalSize: 176,
  goalWidth: 176,
  goalDepth: 35,
  runOff: 45,
  spawnDistance: 300,
  kickOffRadius: 75,
  bgColor: '#1D2431',
  postRadius: 8,
  postColor: '#ffffff'
};

export const STADIUM_CLASSIC: StadiumPreset = {
  id: 'classic',
  name: 'Mediano (3v3 Clásico)',
  description: '1200x540 - Arcos 189 (3v3) by Yami',
  width: 1200,
  height: 540,
  goalSize: 189,
  goalWidth: 189,
  goalDepth: 35,
  runOff: 45,
  spawnDistance: 360,
  kickOffRadius: 80,
  bgColor: '#1D2431',
  postRadius: 8,
  postColor: '#ffffff'
};

export const STADIUM_BIG: StadiumPreset = {
  id: 'big',
  name: 'Grande (4v4)',
  description: '1600x720 - Arcos 216 (4v4) by Yami',
  width: 1600,
  height: 720,
  goalSize: 216,
  goalWidth: 216,
  goalDepth: 35,
  runOff: 45,
  spawnDistance: 480,
  kickOffRadius: 90,
  bgColor: '#1D2431',
  postRadius: 8,
  postColor: '#ffffff'
};

export const STADIUM_7V7: StadiumPreset = {
  id: '7v7',
  name: 'Profesional (7v7)',
  description: '2100x940 - Arcos 245 (7v7) by Yami',
  width: 2100,
  height: 940,
  goalSize: 245,
  goalWidth: 245,
  goalDepth: 40,
  runOff: 50,
  spawnDistance: 620,
  kickOffRadius: 105,
  bgColor: '#1D2431',
  postRadius: 8,
  postColor: '#ffffff'
};

export const STADIUM_11V11: StadiumPreset = {
  id: '11v11',
  name: 'Mundialista (11v11)',
  description: '2700x1200 - Arcos 285 (11v11) by Yami',
  width: 2700,
  height: 1200,
  goalSize: 285,
  goalWidth: 285,
  goalDepth: 45,
  runOff: 55,
  spawnDistance: 780,
  kickOffRadius: 120,
  bgColor: '#1D2431',
  postRadius: 9,
  postColor: '#ffffff'
};

export const STADIUM_AF_3V3: StadiumPreset = {
  id: 'AF 3v3',
  name: 'AF 3v3 Official',
  description: '840x400 - Arcos 176 (AF 3v3)',
  width: 840,
  height: 400,
  goalSize: 176,
  goalWidth: 176,
  goalDepth: 35,
  kickOffRadius: 75,
  runOff: 50,
  spawnDistance: 250,
  bgColor: '#2E5A27',
  postRadius: 8,
  postColor: '#ffffff',
  ballPhysics: {
    radius: 5.8,
    bCoef: 0.412,
    invMass: 1.5,
    color: '#ffffff'
  },
  playerPhysics: {
    acceleration: 0.11,
    kickingAcceleration: 0.083,
    kickStrength: 4.545,
    bCoef: 0
  }
};

export const STADIUM_PRESETS: Record<string, StadiumPreset> = {
  individual: STADIUM_INDIVIDUAL,
  '1v1': STADIUM_INDIVIDUAL,
  'AF 3v3': STADIUM_AF_3V3,
  'AF 3v3 Official': STADIUM_AF_3V3,
  af3v3: STADIUM_AF_3V3,
  af_3v3: STADIUM_AF_3V3,
  small: STADIUM_SMALL,
  '2v2': STADIUM_SMALL,
  classic: STADIUM_CLASSIC,
  medium: STADIUM_CLASSIC,
  mediano: STADIUM_CLASSIC,
  Mediano: STADIUM_CLASSIC,
  '3v3': STADIUM_CLASSIC,
  big: STADIUM_BIG,
  '4v4': STADIUM_BIG,
  '7v7': STADIUM_7V7,
  profesional: STADIUM_7V7,
  '11v11': STADIUM_11V11,
  mundialista: STADIUM_11V11
};

export type StadiumRegistryMap = Record<string, StadiumPreset> & {
  getStadium: (id: StadiumId | string, customOptions?: Partial<StadiumOptions>) => Stadium;
};

export const StadiumRegistry: StadiumRegistryMap = Object.defineProperty(
  STADIUM_PRESETS as StadiumRegistryMap,
  'getStadium',
  {
    value: (
      id: StadiumId | string = defaultStadium,
      customOptions?: Partial<StadiumOptions>
    ): Stadium => createStadium(id, customOptions),
    enumerable: false,
    configurable: true,
    writable: false
  }
);

export const DEFAULT_STADIUM_ID: StadiumId = 'mediano';

export function createStadium(
  id: StadiumId | string = defaultStadium,
  customOptions?: Partial<StadiumOptions>
): Stadium {
  let preset: StadiumPreset;
  if (id === 'individual' || id === '1v1' || id === 'Individual' || id === 'Individual (1v1)') {
    preset = STADIUM_INDIVIDUAL;
  } else if (id === 'AF 3v3' || id === 'AF 3v3 Official' || id === 'af_3v3' || id === 'af3v3') {
    preset = STADIUM_AF_3V3;
  } else if (
    id === 'small' ||
    id === '2v2' ||
    id === 'Small' ||
    id === 'Pequeño' ||
    id === 'Pequeño (2v2)' ||
    id === 'Small Arena'
  ) {
    preset = STADIUM_SMALL;
  } else if (
    id === 'big' ||
    id === '4v4' ||
    id === 'Big' ||
    id === 'Grande' ||
    id === 'Grande (4v4)' ||
    id === 'Big Stadium'
  ) {
    preset = STADIUM_BIG;
  } else if (
    id === '7v7' ||
    id === 'profesional' ||
    id === 'Profesional' ||
    id === 'Profesional (7v7)' ||
    id === 'Estadio 7v7'
  ) {
    preset = STADIUM_7V7;
  } else if (
    id === '11v11' ||
    id === 'mundialista' ||
    id === 'Mundialista' ||
    id === 'Mundialista (11v11)' ||
    id === 'Estadio 11v11'
  ) {
    preset = STADIUM_11V11;
  } else if (
    id === 'classic' ||
    id === 'medium' ||
    id === 'mediano' ||
    id === '3v3' ||
    id === 'Mediano' ||
    id === 'Mediano (3v3)' ||
    id === 'Classic' ||
    id === 'Classic Stadium'
  ) {
    preset = STADIUM_CLASSIC;
  } else {
    const presetKey =
      id in STADIUM_PRESETS ? id : defaultStadium in STADIUM_PRESETS ? defaultStadium : 'mediano';
    preset = STADIUM_PRESETS[presetKey];
  }

  return new Stadium({
    id: preset.id,
    name: preset.name,
    width: preset.width,
    height: preset.height,
    goalSize: preset.goalSize,
    goalDepth: preset.goalDepth,
    runOff: preset.runOff,
    spawnDistance: preset.spawnDistance,
    kickOffRadius: preset.kickOffRadius,
    bgColor: preset.bgColor,
    postRadius: preset.postRadius,
    postColor: preset.postColor,
    ballPhysics: preset.ballPhysics,
    playerPhysics: preset.playerPhysics,
    leftGoalPos: preset.leftGoalPos,
    rightGoalPos: preset.rightGoalPos,
    ...customOptions
  });
}
