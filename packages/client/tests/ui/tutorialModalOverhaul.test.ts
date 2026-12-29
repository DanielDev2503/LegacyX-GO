// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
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
    const { getByTestId, container } = render(TutorialModal, {
      props: { isOpen: true, onClose: () => {} }
    });

    expect(TUTORIAL_STEPS).toHaveLength(6);
    expect(getByTestId('tutorial-modal')).toBeInTheDocument();
    expect(getByTestId('tutorial-step-controls')).toBeInTheDocument();
    expect(getByTestId('tutorial-playable-stage')).toBeInTheDocument();
    expect(getByTestId('tutorial-mode-pc')).toBeInTheDocument();
    expect(getByTestId('tutorial-mode-mobile')).toBeInTheDocument();
    expect(getByTestId('tutorial-mode-gamepad')).toBeInTheDocument();
    expect(getByTestId('btn-tutorial-controls-toggle')).toBeInTheDocument();

    // Drill pills & exact keycap prompts (no wall of prose)
    expect(container.textContent).toContain('Mover');
    expect(container.textContent).toContain('Patear');
    expect(container.textContent).toContain('Turbo');
    expect(container.textContent).toContain('Dash');
    expect(container.textContent).toContain('Magnus');
    expect(container.textContent).toContain('W A S D');

    // Must never show old erroneous bindings
    expect(container.textContent).not.toContain('Q / E');
    expect(container.innerHTML).not.toContain('C:</b> Dash');
  });

  it('automatically adapts playable stage to mobile layout with touch joystick and action buttons', () => {
    gameUI.setViewportEnvironment(390, 844, true, false, true, true);
    const { getByTestId, container } = render(TutorialModal, {
      props: { isOpen: true, onClose: () => {} }
    });

    expect(container.textContent).toContain('MÓVIL');
    expect(getByTestId('tutorial-touch-controls')).toBeInTheDocument();
    expect(container.textContent).toContain('Patear');
    expect(container.textContent).toContain('Turbo');
    expect(container.textContent).toContain('Dash');
  });

  it('switches interactively between PC, Mobile, and Gamepad modes and toggles controls reference sheet', async () => {
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    const { getByTestId, queryByTestId } = render(TutorialModal, {
      props: { isOpen: true, onClose: () => {} }
    });

    await fireEvent.click(getByTestId('tutorial-mode-mobile'));
    expect(getByTestId('tutorial-touch-controls')).toBeInTheDocument();

    await fireEvent.click(getByTestId('tutorial-mode-gamepad'));
    expect(queryByTestId('tutorial-touch-controls')).toBeNull();

    await fireEvent.click(getByTestId('btn-tutorial-controls-toggle'));
    expect(getByTestId('tutorial-modal')).toBeInTheDocument();
  });
});
