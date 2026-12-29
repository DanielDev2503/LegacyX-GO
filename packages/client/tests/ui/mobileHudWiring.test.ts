// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import MobileControlsOverlay from '../../src/ui/hud/MobileControlsOverlay.svelte';

describe('Mobile HUD & App Wiring (Phase 5)', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.fsmPhase = 'PLAYING';
    gameUI.matchPhase = 2;
    gameUI.closeModal();
    gameUI.isHudEditorOpen = false;
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.isPracticeMode = false;
    gameUI.localPlayerId = 1;
    gameUI.nickname = 'Player1';
    gameUI.activeGoalScorerId = null;
    gameUI.onSkipGoalReplay = null;
    gameUI.settings.mobileControlsEnabled = 'auto';
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
  });

  afterEach(() => {
    gameUI.isHudEditorOpen = false;
    gameUI.activeModal = 'NONE';
    gameUI.activeGoalScorerId = null;
    gameUI.settings.mobileControlsEnabled = 'auto';
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
  });

  it('keeps desktop InGameHUD behavior untouched when isMobileLayout is false', () => {
    gameUI.matchPhase = 3.5;
    gameUI.activeGoalScorerId = 1;

    const { container } = render(InGameHUD);
    expect(gameUI.isMobileLayout).toBe(false);
    expect(container.querySelector('.hud-root.is-mobile')).toBeNull();
    expect(container.querySelector('.hud-chat-container')).not.toBeNull();
    expect(container.querySelector('.mobile-controls-overlay')).toBeNull();
    expect(container.querySelector('#btn-mobile-chat-toggle')).toBeNull();
    expect(container.querySelector('#btn-hud-pause')).toBeNull();
    expect(container.textContent).toContain('Pulsa ENTER para saltar');
  });

  it('mounts MobileControlsOverlay, collapsed chat, top-bar pause, and touch skip button on mobile layout', async () => {
    gameUI.setViewportEnvironment(844, 390, true, false, true, true);
    expect(gameUI.isMobileLayout).toBe(true);

    // 1. Default mobile HUD while playing
    const playView = render(InGameHUD);
    expect(playView.container.querySelector('.is-mobile')).not.toBeNull();
    expect(playView.container.querySelector('.mobile-controls-overlay')).not.toBeNull();
    expect(playView.container.querySelector('.mobile-joystick-zone')).not.toBeNull();
    expect(playView.container.querySelector('.mobile-action-cluster')).not.toBeNull();
    expect(playView.container.querySelector('#btn-mobile-chat-toggle')).not.toBeNull();
    expect(playView.container.querySelector('.hud-chat-container')).toBeNull();
    expect(playView.container.querySelector('#btn-hud-pause')).not.toBeNull();
    playView.unmount();

    // 2. Modal open hides overlay unless HUD editor is active
    gameUI.activeModal = 'SETTINGS';
    const settingsView = render(InGameHUD);
    expect(settingsView.container.querySelector('.mobile-controls-overlay')).toBeNull();
    settingsView.unmount();

    gameUI.isHudEditorOpen = true;
    const editorView = render(InGameHUD);
    expect(editorView.container.querySelector('.mobile-controls-overlay')).not.toBeNull();
    editorView.unmount();
    gameUI.isHudEditorOpen = false;
    gameUI.activeModal = 'NONE';

    // 3. Goal replay skip button renders touch copy when scorer and triggers callback on click
    const onSkip = vi.fn();
    gameUI.matchPhase = 3.5;
    gameUI.activeGoalScorerId = 1;
    gameUI.onSkipGoalReplay = onSkip;
    const replayView = render(InGameHUD);
    const skipBtn = replayView.container.querySelector('#btn-hud-skip-replay');
    expect(skipBtn).not.toBeNull();
    expect(skipBtn?.textContent).toContain('Saltar repetición');
    await fireEvent.click(skipBtn!);
    expect(onSkip).toHaveBeenCalledTimes(1);
    replayView.unmount();

    // 4. Pause button hides for non-host non-admin or in STOP phase
    gameUI.matchPhase = 2;
    gameUI.isHost = false;
    gameUI.isAdmin = false;
    const guestView = render(InGameHUD);
    expect(guestView.container.querySelector('#btn-hud-pause')).toBeNull();
    guestView.unmount();

    gameUI.isHost = true;
    gameUI.matchPhase = 0;
    const stopView = render(InGameHUD);
    expect(stopView.container.querySelector('#btn-hud-pause')).toBeNull();
    stopView.unmount();
  });

  it('toggles mobile chat panel open and closed interactively and renders MobileControlsOverlay standalone', async () => {
    gameUI.setViewportEnvironment(844, 390, true, false, true, true);

    const hudView = render(InGameHUD);
    const toggleBtn = hudView.container.querySelector('#btn-mobile-chat-toggle');
    expect(toggleBtn).not.toBeNull();
    await fireEvent.click(toggleBtn!);

    const closeBtn = hudView.container.querySelector('#btn-mobile-chat-close');
    expect(closeBtn).not.toBeNull();
    await fireEvent.click(closeBtn!);
    expect(hudView.container.querySelector('#btn-mobile-chat-close')).toBeNull();
    hudView.unmount();

    const controlsView = render(MobileControlsOverlay);
    expect(controlsView.container.querySelector('.mobile-joystick-zone')).not.toBeNull();
    expect(controlsView.container.querySelector('.mobile-action-cluster')).not.toBeNull();
    controlsView.unmount();
  });
});
