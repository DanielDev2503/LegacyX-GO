import { afterEach, describe, expect, it } from 'vitest';
import {
  buildTutorialControlSummary,
  formatCompactKey
} from '../../src/ui/components/tutorialControls';
import { DEFAULT_KEYBINDS, gameUI } from '../../src/ui/state/gameUI.svelte';

describe('Tutorial Controls Summary & Accurate Default Controls', () => {
  afterEach(() => {
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    gameUI.isGamepadActive = false;
    gameUI.resetKeybinds();
  });

  it('maps real DEFAULT_KEYBINDS accurately without Q/E or C errors', () => {
    const summary = buildTutorialControlSummary(DEFAULT_KEYBINDS);

    expect(summary.pc.up.label).toBe('W');
    expect(summary.pc.left.label).toBe('A');
    expect(summary.pc.down.label).toBe('S');
    expect(summary.pc.right.label).toBe('D');
    expect(summary.pc.kick.label).toBe('ESPACIO');
    expect(summary.pc.turbo.label).toBe('SHIFT');
    expect(summary.pc.dash.label).toBe('↑');
    expect(summary.pc.curveLeft.label).toBe('←');
    expect(summary.pc.curveRight.label).toBe('→');
    expect(summary.pc.focusBall.label).toBe('V / TAB');
    expect(summary.pc.pause.label).toBe('P');
    expect(summary.pc.menu.label).toBe('ESC');
    expect(summary.pc.chat.label).toBe('ENTER');

    expect(summary.gamepad.kick.label).toBe('A / ✕');
    expect(summary.gamepad.dash.label).toBe('B / ○');
    expect(summary.gamepad.turbo.label).toBe('RT / R2');
    expect(summary.gamepad.curveLeft.label).toBe('LB / L1');
    expect(summary.gamepad.curveRight.label).toBe('RB / R1');
    expect(summary.gamepad.focusBall.label).toBe('Y / △');

    expect(formatCompactKey('Mouse0')).toBe('CLICK IZQ');
    expect(formatCompactKey('KeyQ')).toBe('Q');
  });

  it('reflects user-remapped custom keybinds dynamically', () => {
    const custom = {
      ...DEFAULT_KEYBINDS,
      kick: ['Mouse0'],
      dash: ['KeyC'],
      curveLeft: ['KeyQ'],
      curveRight: ['KeyE']
    };
    const summary = buildTutorialControlSummary(custom);

    expect(summary.pc.kick.label).toBe('CLICK IZQ');
    expect(summary.pc.kick.isCustom).toBe(true);
    expect(summary.pc.dash.label).toBe('C');
    expect(summary.pc.curveLeft.label).toBe('Q');
    expect(summary.pc.curveRight.label).toBe('E');
  });
});
