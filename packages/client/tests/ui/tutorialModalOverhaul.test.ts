import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import TutorialModal from '../../src/ui/modals/TutorialModal.svelte';
import {
  TUTORIAL_STEPS,
  buildTutorialControlSummary,
  formatCompactKey
} from '../../src/ui/components/tutorialControls';
import { DEFAULT_KEYBINDS, gameUI } from '../../src/ui/state/gameUI.svelte';

describe('TutorialModal Overhaul & Accurate Default Controls', () => {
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

  it('renders 5-drill playable tutorial stage cleanly with keycap prompts & controls sheet button', () => {
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    const out = render(TutorialModal, { props: { isOpen: true, onClose: () => {} } });

    expect(TUTORIAL_STEPS).toHaveLength(6);
    expect(out.body).toContain('data-testid="tutorial-modal"');
    expect(out.body).toContain('data-testid="tutorial-step-controls"');
    expect(out.body).toContain('data-testid="tutorial-playable-stage"');
    expect(out.body).toContain('data-testid="tutorial-mode-pc"');
    expect(out.body).toContain('data-testid="tutorial-mode-mobile"');
    expect(out.body).toContain('data-testid="tutorial-mode-gamepad"');
    expect(out.body).toContain('data-testid="btn-tutorial-controls-toggle"');

    // Drill pills & exact keycap prompts (no wall of prose)
    expect(out.body).toContain('Mover');
    expect(out.body).toContain('Patear');
    expect(out.body).toContain('Turbo');
    expect(out.body).toContain('Dash');
    expect(out.body).toContain('Magnus');
    expect(out.body).toContain('W A S D');

    // Must never show old erroneous bindings
    expect(out.body).not.toContain('Q / E');
    expect(out.body).not.toContain('C:</b> Dash');
  });

  it('automatically adapts playable stage to mobile layout with touch joystick and action buttons', () => {
    gameUI.setViewportEnvironment(390, 844, true, false, true, true);
    const out = render(TutorialModal, { props: { isOpen: true, onClose: () => {} } });

    expect(out.body).toContain('MÓVIL');
    expect(out.body).toContain('data-testid="tutorial-touch-controls"');
    expect(out.body).toContain('Patear');
    expect(out.body).toContain('Turbo');
    expect(out.body).toContain('Dash');
  });

  it('complies with Cyber-Pitch rules (no backdrop-filter blur and Svelte 5 runes only)', () => {
    const modalSrc = readFileSync(
      resolve(__dirname, '../../src/ui/modals/TutorialModal.svelte'),
      'utf8'
    );
    const playableSrc = readFileSync(
      resolve(__dirname, '../../src/ui/components/TutorialPlayableStage.svelte'),
      'utf8'
    );

    for (const src of [modalSrc, playableSrc]) {
      expect(src).not.toMatch(/backdrop-filter\s*:/);
      expect(src).not.toMatch(/\bexport\s+let\b/);
      expect(src).not.toMatch(/^\s*\$:\s+/m);
    }
  });
});
