import {
  DEFAULT_GAMEPAD_BINDS,
  DEFAULT_KEYBINDS,
  type GamepadBindConfig,
  type KeybindConfig
} from '../state/gameUI.svelte.js';

export type TutorialControlMode = 'pc' | 'mobile' | 'gamepad';
export type TutorialStepId = 'controls' | 'curve' | 'stamina' | 'camera' | 'modes' | 'lineup';

export interface TutorialStepMeta {
  id: TutorialStepId;
  shortLabel: string;
  title: string;
  mobileTitle?: string;
}

export const TUTORIAL_STEPS: readonly TutorialStepMeta[] = [
  {
    id: 'controls',
    shortLabel: 'Controles',
    title: 'Movimiento y Controles',
    mobileTitle: 'Controles Táctiles y Mando'
  },
  {
    id: 'curve',
    shortLabel: 'Tiro y Rosca',
    title: 'Disparo Potente y Efecto Magnus'
  },
  {
    id: 'stamina',
    shortLabel: 'Turbo y Dash',
    title: 'Turbo, Dash y Estamina'
  },
  {
    id: 'camera',
    shortLabel: 'Cámara y HUD',
    title: 'Cámara al Balón, Chat y HUD'
  },
  {
    id: 'modes',
    shortLabel: 'Modos',
    title: 'Entrenamiento vs Salas Online'
  },
  {
    id: 'lineup',
    shortLabel: 'Táctica',
    title: 'Capitanía y Posiciones en Cancha'
  }
] as const;

export interface ActionKeyEntry {
  keys: string[];
  label: string;
  isCustom: boolean;
}

export interface TutorialControlSummary {
  pc: {
    up: ActionKeyEntry;
    down: ActionKeyEntry;
    left: ActionKeyEntry;
    right: ActionKeyEntry;
    kick: ActionKeyEntry;
    turbo: ActionKeyEntry;
    dash: ActionKeyEntry;
    curveLeft: ActionKeyEntry;
    curveRight: ActionKeyEntry;
    focusBall: ActionKeyEntry;
    pause: ActionKeyEntry;
    menu: ActionKeyEntry;
    chat: ActionKeyEntry;
  };
  gamepad: {
    kick: ActionKeyEntry;
    turbo: ActionKeyEntry;
    dash: ActionKeyEntry;
    curveLeft: ActionKeyEntry;
    curveRight: ActionKeyEntry;
    focusBall: ActionKeyEntry;
    pause: ActionKeyEntry;
    menu: ActionKeyEntry;
  };
}

const COMPACT_GAMEPAD_LABELS: Record<string, string> = {
  Gamepad0: 'A / ✕',
  Gamepad1: 'B / ○',
  Gamepad2: 'X / □',
  Gamepad3: 'Y / △',
  Gamepad4: 'LB / L1',
  Gamepad5: 'RB / R1',
  Gamepad6: 'LT / L2',
  Gamepad7: 'RT / R2',
  Gamepad8: 'Select',
  Gamepad9: 'Start',
  Gamepad10: 'L3',
  Gamepad11: 'R3',
  Gamepad12: 'D-Pad ↑',
  Gamepad13: 'D-Pad ↓',
  Gamepad14: 'D-Pad ←',
  Gamepad15: 'D-Pad →',
  Gamepad16: 'Guía'
};

const COMPACT_KEY_LABELS: Record<string, string> = {
  Space: 'ESPACIO',
  ShiftLeft: 'SHIFT',
  ShiftRight: 'SHIFT DER',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL DER',
  AltLeft: 'ALT',
  AltRight: 'ALT DER',
  Tab: 'TAB',
  Escape: 'ESC',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Mouse0: 'CLICK IZQ',
  Mouse1: 'CLICK MED',
  Mouse2: 'CLICK DER'
};

export function formatCompactKey(code: string): string {
  if (!code) return '---';
  if (COMPACT_GAMEPAD_LABELS[code]) return COMPACT_GAMEPAD_LABELS[code]!;
  if (COMPACT_KEY_LABELS[code]) return COMPACT_KEY_LABELS[code]!;
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  return code.toUpperCase();
}

export function formatActionKeys(codes: string[] | undefined, fallback: string[]): string[] {
  const source = Array.isArray(codes) && codes.length > 0 ? codes : fallback;
  const seen = new Set<string>();
  const formatted: string[] = [];
  for (let i = 0; i < source.length; i++) {
    const label = formatCompactKey(source[i]!);
    if (label && label !== '---' && !seen.has(label)) {
      seen.add(label);
      formatted.push(label);
    }
  }
  if (formatted.length === 0) {
    for (let i = 0; i < fallback.length; i++) {
      const label = formatCompactKey(fallback[i]!);
      if (label && label !== '---' && !seen.has(label)) {
        seen.add(label);
        formatted.push(label);
      }
    }
  }
  return formatted;
}

function sameBindings(actual: string[] | undefined, defaults: string[]): boolean {
  if (!Array.isArray(actual) || actual.length === 0) return true;
  if (actual.length !== defaults.length) return false;
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== defaults[i]) return false;
  }
  return true;
}

function buildEntry(
  codes: string[] | undefined,
  defaults: string[]
): ActionKeyEntry {
  const keys = formatActionKeys(codes, defaults);
  return {
    keys,
    label: keys.join(' / '),
    isCustom: !sameBindings(codes, defaults)
  };
}

export function buildTutorialControlSummary(
  keybinds?: Partial<KeybindConfig>,
  gamepadBinds?: Partial<GamepadBindConfig>
): TutorialControlSummary {
  const kb = keybinds ?? DEFAULT_KEYBINDS;
  const gp = gamepadBinds ?? DEFAULT_GAMEPAD_BINDS;

  return {
    pc: {
      up: buildEntry(kb.up, DEFAULT_KEYBINDS.up),
      down: buildEntry(kb.down, DEFAULT_KEYBINDS.down),
      left: buildEntry(kb.left, DEFAULT_KEYBINDS.left),
      right: buildEntry(kb.right, DEFAULT_KEYBINDS.right),
      kick: buildEntry(kb.kick, DEFAULT_KEYBINDS.kick),
      turbo: buildEntry(kb.turbo, DEFAULT_KEYBINDS.turbo),
      dash: buildEntry(kb.dash, DEFAULT_KEYBINDS.dash),
      curveLeft: buildEntry(kb.curveLeft, DEFAULT_KEYBINDS.curveLeft),
      curveRight: buildEntry(kb.curveRight, DEFAULT_KEYBINDS.curveRight),
      focusBall: buildEntry(kb.focusBall, DEFAULT_KEYBINDS.focusBall),
      pause: buildEntry(kb.pause, DEFAULT_KEYBINDS.pause),
      menu: buildEntry(kb.menu, DEFAULT_KEYBINDS.menu),
      chat: buildEntry(kb.chat, DEFAULT_KEYBINDS.chat)
    },
    gamepad: {
      kick: buildEntry(gp.kick, DEFAULT_GAMEPAD_BINDS.kick),
      turbo: buildEntry(gp.turbo, DEFAULT_GAMEPAD_BINDS.turbo),
      dash: buildEntry(gp.dash, DEFAULT_GAMEPAD_BINDS.dash),
      curveLeft: buildEntry(gp.curveLeft, DEFAULT_GAMEPAD_BINDS.curveLeft),
      curveRight: buildEntry(gp.curveRight, DEFAULT_GAMEPAD_BINDS.curveRight),
      focusBall: buildEntry(gp.focusBall, DEFAULT_GAMEPAD_BINDS.focusBall),
      pause: buildEntry(gp.pause, DEFAULT_GAMEPAD_BINDS.pause),
      menu: buildEntry(gp.menu, DEFAULT_GAMEPAD_BINDS.menu)
    }
  };
}
