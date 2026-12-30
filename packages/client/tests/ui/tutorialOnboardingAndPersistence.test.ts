// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineInstance } from '@legacyx/core';
import {
  ENGINE_TUTORIAL_STAGES,
  TUTORIAL_PROGRESS_STORAGE_KEY,
  TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY,
  engineTutorialController
} from '../../src/game/EngineTutorialController.svelte.js';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import LobbyTrainingView from '../../src/ui/components/LobbyTrainingView.svelte';
import TutorialHudOverlay from '../../src/ui/hud/TutorialHudOverlay.svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';

describe('First-visit tutorial prompt, compact toolbar button, and local progress persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    engineTutorialController.stop();
    engineTutorialController.resetSessionStateForTests();
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    vi.spyOn(chatStore, 'joinGlobalChat').mockImplementation(() => {});
    chatStore.toggleMobileDrawer(false);
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.clearModalStack();
    gameUI.pendingInviteRoomId = null;
    gameUI.roomDisconnectNotice = null;
    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.username = 'Invitado';
  });

  afterEach(() => {
    engineTutorialController.stop();
    localStorage.clear();
    engineTutorialController.resetSessionStateForTests();
    vi.restoreAllMocks();
  });

  it('persists completedStages, isFinished, and completedAt across reloads and preserves metadata during replay', () => {
    const engine = new EngineInstance('mediano');
    engine.addPlayer(1, 'red');
    engineTutorialController.start(engine, null, 1);

    // Complete first 2 stages
    engineTutorialController.skipStage();
    engineTutorialController.skipStage();
    expect(engineTutorialController.completedStages).toEqual([true, true, false, false, false]);
    expect(engineTutorialController.completedCount).toBe(2);
    expect(engineTutorialController.isFinished).toBe(false);

    const partialRaw = localStorage.getItem(TUTORIAL_PROGRESS_STORAGE_KEY);
    expect(partialRaw).not.toBeNull();
    const partialParsed = JSON.parse(partialRaw!);
    expect(partialParsed.completedStages).toEqual([true, true, false, false, false]);
    expect(partialParsed.isFinished).toBe(false);
    expect(partialParsed.completedAt).toBeNull();

    // Complete remaining 3 stages
    engineTutorialController.skipStage();
    engineTutorialController.skipStage();
    engineTutorialController.skipStage();
    expect(engineTutorialController.completedStages).toEqual([true, true, true, true, true]);
    expect(engineTutorialController.isFinished).toBe(true);
    expect(typeof engineTutorialController.completedAt).toBe('string');
    const originalCompletedAt = engineTutorialController.completedAt;

    // Simulate full page reload hydration
    engineTutorialController.stop();
    engineTutorialController.hydrateFromStorage();
    expect(engineTutorialController.completedStages).toEqual([true, true, true, true, true]);
    expect(engineTutorialController.isFinished).toBe(true);
    expect(engineTutorialController.completedAt).toBe(originalCompletedAt);
    expect(engineTutorialController.hasSavedCompletion).toBe(true);

    // Replaying a stage must keep prior completion metadata intact
    engineTutorialController.start(engine, null, 1);
    expect(engineTutorialController.isFinished).toBe(false);
    expect(engineTutorialController.completedStages).toEqual([true, true, true, true, true]);
    expect(engineTutorialController.completedAt).toBe(originalCompletedAt);
    expect(engineTutorialController.hasSavedCompletion).toBe(true);

    engineTutorialController.selectStage(2);
    engineTutorialController.repeatStage();
    expect(engineTutorialController.completedAt).toBe(originalCompletedAt);
    const afterReplay = JSON.parse(localStorage.getItem(TUTORIAL_PROGRESS_STORAGE_KEY)!);
    expect(afterReplay.isFinished).toBe(true);
    expect(afterReplay.completedAt).toBe(originalCompletedAt);
  });

  it('handles restricted localStorage environments safely without throwing runtime errors', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });

    expect(() => engineTutorialController.hydrateFromStorage()).not.toThrow();
    expect(() => engineTutorialController.markWelcomePromptDismissed()).not.toThrow();
    expect(engineTutorialController.hasDismissedWelcomePrompt()).toBe(true);
    expect(engineTutorialController.shouldShowFirstVisitPrompt()).toBe(false);
  });

  it('shows first-visit welcome modal once, launches tutorial on primary CTA, and permanently dismisses on secondary CTA', async () => {
    const enterSpy = vi.spyOn(gameUI, 'enterTutorialMode').mockImplementation(() => {});

    // 1. Fresh visit shows modal; clicking dismiss saves flag and hides permanently
    const firstVisit = render(Lobby);
    expect(firstVisit.getByTestId('tutorial-welcome-modal')).toBeInTheDocument();
    await fireEvent.click(firstVisit.getByTestId('tutorial-welcome-dismiss-btn'));
    expect(firstVisit.queryByTestId('tutorial-welcome-modal')).toBeNull();
    expect(localStorage.getItem(TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY)).not.toBeNull();
    firstVisit.unmount();

    // 2. Subsequent visit does not show modal
    const secondVisit = render(Lobby);
    expect(secondVisit.queryByTestId('tutorial-welcome-modal')).toBeNull();
    secondVisit.unmount();

    // 3. Fresh browser session clicking primary CTA launches enterTutorialMode & records dismissal
    localStorage.clear();
    engineTutorialController.resetSessionStateForTests();
    const freshStart = render(Lobby);
    expect(freshStart.getByTestId('tutorial-welcome-modal')).toBeInTheDocument();
    await fireEvent.click(freshStart.getByTestId('tutorial-welcome-start-btn'));
    expect(enterSpy).toHaveBeenCalledTimes(1);
    expect(freshStart.queryByTestId('tutorial-welcome-modal')).toBeNull();
    expect(localStorage.getItem(TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY)).not.toBeNull();
    freshStart.unmount();
  });

  it('never shows first-visit modal when a deep-linked room invite is pending or tutorial is already completed', () => {
    // Deep-linked room invite
    gameUI.pendingInviteRoomId = 'ROOM99';
    const inviteLobby = render(Lobby);
    expect(inviteLobby.queryByTestId('tutorial-welcome-modal')).toBeNull();
    inviteLobby.unmount();

    // Already completed in localStorage (even without welcome dismissed flag)
    gameUI.pendingInviteRoomId = null;
    localStorage.setItem(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        completedStages: [true, true, true, true, true],
        isFinished: true,
        completedAt: '2026-12-29T12:00:00.000Z'
      })
    );
    engineTutorialController.resetSessionStateForTests();
    const completedLobby = render(Lobby);
    expect(completedLobby.queryByTestId('tutorial-welcome-modal')).toBeNull();
    completedLobby.unmount();
  });

  it('renders a compact tutorial action button inside .rooms-controls and triggers enterTutorialMode()', async () => {
    localStorage.setItem(TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY, '1');
    engineTutorialController.resetSessionStateForTests();
    const enterSpy = vi.spyOn(gameUI, 'enterTutorialMode').mockImplementation(() => {});

    const lobbyView = render(Lobby);
    const toolbarBtn = lobbyView.getByTestId('toolbar-tutorial-btn');
    expect(toolbarBtn).toBeInTheDocument();
    expect(toolbarBtn.closest('.rooms-controls')).not.toBeNull();

    await fireEvent.click(toolbarBtn);
    expect(enterSpy).toHaveBeenCalledTimes(1);
    lobbyView.unmount();
  });

  it('displays local completion badge and next-step shortcuts in TutorialHudOverlay completion card', async () => {
    localStorage.setItem(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        completedStages: [true, true, true, true, true],
        isFinished: true,
        completedAt: '2026-12-29T12:00:00.000Z'
      })
    );
    engineTutorialController.resetSessionStateForTests();

    const onExit = vi.fn();
    const onGoPractice = vi.fn();
    const onGoMissions = vi.fn();
    const onGoCreateAccount = vi.fn();

    const hudView = render(TutorialHudOverlay, {
      props: { onExit, onGoPractice, onGoMissions, onGoCreateAccount }
    });

    const badge = hudView.getByTestId('tutorial-complete-badge');
    expect(badge.textContent).toContain(`${ENGINE_TUTORIAL_STAGES.length}/5 completado`);

    await fireEvent.click(hudView.getByTestId('tutorial-complete-missions-btn'));
    expect(onGoMissions).toHaveBeenCalledTimes(1);

    await fireEvent.click(hudView.getByTestId('tutorial-complete-register-btn'));
    expect(onGoCreateAccount).toHaveBeenCalledTimes(1);
    hudView.unmount();
  });

  it('displays saved stage count (X/5 or Completado ✓) on the tutorial card in LobbyTrainingView', () => {
    // 0/5 fresh
    const freshView = render(LobbyTrainingView);
    expect(freshView.getByTestId('training-tutorial-progress').textContent?.trim()).toBe('0/5');
    freshView.unmount();

    // 2/5 partial
    localStorage.setItem(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        completedStages: [true, true, false, false, false],
        isFinished: false,
        completedAt: null
      })
    );
    engineTutorialController.resetSessionStateForTests();
    const partialView = render(LobbyTrainingView);
    expect(partialView.getByTestId('training-tutorial-progress').textContent?.trim()).toBe('2/5');
    partialView.unmount();

    // 5/5 completed
    localStorage.setItem(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        completedStages: [true, true, true, true, true],
        isFinished: true,
        completedAt: '2026-12-29T12:00:00.000Z'
      })
    );
    engineTutorialController.resetSessionStateForTests();
    const doneView = render(LobbyTrainingView);
    expect(doneView.getByTestId('training-tutorial-progress').textContent?.trim()).toBe(
      'Completado ✓'
    );
    doneView.unmount();
  });
});
