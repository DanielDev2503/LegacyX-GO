// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
import { INPUT_FLAG_KICK, MatchPhase } from '@legacyx/core';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { matchRecorder } from '../../src/recorder/MatchRecorder.svelte.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import { createPlayInputController } from '../../src/controllers/play/PlayInputController.js';
import type { PlaySessionContext } from '../../src/controllers/play/playSessionContext.js';

describe('InGameHUD & PostMatchCarousel Integration Suite (Cyber-Pitch HUD)', () => {
  beforeEach(() => {
    // Reset state before each test
    gameUI.fsmPhase = 'PLAYING';
    gameUI.redScore = 0;
    gameUI.blueScore = 3;
    gameUI.redPossession = 42;
    gameUI.bluePossession = 58;
    gameUI.matchTimeFormatted = '01:27';
    gameUI.activeRoomName = 'TORNEO NOCTURNO #12';
    gameUI.matchId = 'CTNYRS';
    gameUI.isAudioMuted = false;
    gameUI.activeModal = 'NONE';
    gameUI.showPostMatchCarousel = false;
  });

  describe('1. GameUIStore FSM & Modal Mapping Synchronization', () => {
    it('accurately maps matchPhase getter for all canonical FSM phases', () => {
      gameUI.fsmPhase = 'STOPPED';
      expect(gameUI.matchPhase).toBe(0);

      gameUI.fsmPhase = 'KICKOFF';
      expect(gameUI.matchPhase).toBe(1);

      gameUI.fsmPhase = 'PLAYING';
      expect(gameUI.matchPhase).toBe(2);

      gameUI.fsmPhase = 'PAUSED';
      expect(gameUI.matchPhase).toBe(2.1);

      gameUI.fsmPhase = 'GOAL';
      expect(gameUI.matchPhase).toBe(3);

      gameUI.fsmPhase = 'STATS';
      expect(gameUI.matchPhase).toBe(5);
    });

    it('accurately sets fsmPhase when matchPhase setter is called', () => {
      gameUI.matchPhase = 0;
      expect(gameUI.fsmPhase).toBe('STOPPED');

      gameUI.matchPhase = 1;
      expect(gameUI.fsmPhase).toBe('KICKOFF');

      gameUI.matchPhase = 2;
      expect(gameUI.fsmPhase).toBe('PLAYING');

      gameUI.matchPhase = 2.1;
      expect(gameUI.fsmPhase).toBe('PAUSED');

      gameUI.matchPhase = 3;
      expect(gameUI.fsmPhase).toBe('GOAL');

      gameUI.matchPhase = 5;
      expect(gameUI.fsmPhase).toBe('STATS');
    });

    it('maps STATS, stats, and TEAM_SELECT properly in openModal', () => {
      gameUI.openModal('stats');
      expect(gameUI.activeModal).toBe('STATS');

      gameUI.openModal('STATS');
      expect(gameUI.activeModal).toBe('STATS');

      gameUI.openModal('TEAM_SELECT');
      expect(gameUI.activeModal).toBe('TEAM_MANAGEMENT');
    });
  });

  describe('2. Telemetry and Kit Resolution', () => {
    it('resolves myTeam, redTeamKit, and blueTeamKit getters without runtime errors', () => {
      expect(['red', 'blue', 'spectator']).toContain(gameUI.myTeam);
      expect(gameUI.redTeamKit).toBeDefined();
      expect(gameUI.blueTeamKit).toBeDefined();
      expect(gameUI.redTeamKit.tag).toBeDefined();
      expect(gameUI.blueTeamKit.tag).toBeDefined();
    });

    it('toggles audio muting reactively via toggleMute', () => {
      const initial = gameUI.isAudioMuted;
      gameUI.toggleMute();
      expect(gameUI.isAudioMuted).toBe(!initial);
      gameUI.toggleMute();
      expect(gameUI.isAudioMuted).toBe(initial);
    });
  });

  describe('3. PostMatch Statistics Data & Accordion Breakdowns', () => {
    it('initializes with empty stats until match conclusion and populates real stats', () => {
      // Inicia vacío (sin mock stats)
      gameUI.resetRoomSession();
      expect(gameUI.redTeamStats).toEqual([]);
      expect(gameUI.blueTeamStats).toEqual([]);
      expect(gameUI.hasCompletedMatch).toBe(false);
      expect(gameUI.mvp).toBeNull();

      // Simular conclusión natural con telemetría real
      const mockStats = [
        {
          playerId: '1',
          playerName: 'CaptainRed',
          nickname: 'CaptainRed',
          team: 'red' as const,
          points: 150,
          goals: 1,
          assists: 1,
          passes: 10,
          saves: 0,
          shots: 4,
          touches: 20,
          hasHattrickBonus: false,
          isCaptain: true
        },
        {
          playerId: '2',
          playerName: 'StrikerBlue',
          nickname: 'StrikerBlue',
          team: 'blue' as const,
          points: 420,
          goals: 3,
          assists: 1,
          passes: 12,
          saves: 1,
          shots: 4,
          touches: 14,
          hasHattrickBonus: true,
          isMvp: true
        }
      ];

      gameUI.redTeamStats = [mockStats[0]];
      gameUI.blueTeamStats = [mockStats[1]];
      gameUI.lastMatchStats = mockStats;
      gameUI.mvp = mockStats[1];
      gameUI.hasCompletedMatch = true;

      expect(gameUI.redTeamStats.length).toBe(1);
      expect(gameUI.blueTeamStats.length).toBe(1);

      const mvpEntry = gameUI.blueTeamStats.find((p) => p.isMvp);
      expect(mvpEntry).toBeDefined();
      expect(mvpEntry?.nickname).toBe('StrikerBlue');
      expect(mvpEntry?.points).toBe(420);
      expect(mvpEntry?.goals).toBe(3);

      const redCaptain = gameUI.redTeamStats.find((p) => p.isCaptain);
      expect(redCaptain).toBeDefined();
      expect(redCaptain?.nickname).toBe('CaptainRed');
    });

    it('computes point breakdowns according to the canonical multipliers', () => {
      const player = {
        playerId: '2',
        playerName: 'StrikerBlue',
        nickname: 'StrikerBlue',
        team: 'blue' as const,
        points: 420,
        goals: 3,
        assists: 1,
        passes: 12,
        saves: 1,
        shots: 4,
        touches: 14,
        hasHattrickBonus: true,
        ownGoals: 0
      };
      gameUI.blueTeamStats = [player];

      // Breakdown rules: Toques (+2), Pases (+10), Tiros (+20), Goles (+100), Autogol (-50)
      const toquesPts = (player.touches ?? 14) * 2;
      const pasesPts = player.passes * 10;
      const tirosPts = player.shots * 20;
      const golesPts = player.goals * 100;
      const autogolPts = player.ownGoals ? -player.ownGoals * 50 : 0;

      expect(toquesPts).toBe(28);
      expect(pasesPts).toBe(120);
      expect(tirosPts).toBe(80);
      expect(golesPts).toBe(300);
      expect(autogolPts).toBe(0);
    });

    it('maintains live possession percentage invariants', () => {
      expect(gameUI.redPossession + gameUI.bluePossession).toBe(100);
      expect(gameUI.redPossession).toBe(42);
      expect(gameUI.bluePossession).toBe(58);
    });
  });

  describe('4. Slide Navigation Lifecycle & Rule ** Compliance', () => {
    it('defaults postMatchSlide to 0 and transitions between Slide 0 (Stats) and Slide 1 (Lobby)', () => {
      gameUI.postMatchSlide = 0;
      expect(gameUI.postMatchSlide).toBe(0);

      // Glide to Slide 1 (Lobby)
      gameUI.postMatchSlide = 1;
      expect(gameUI.postMatchSlide).toBe(1);

      // Glide back to Slide 0 (Stats)
      gameUI.postMatchSlide = 0;
      expect(gameUI.postMatchSlide).toBe(0);
    });

    it('resets match scores and starts match on startMatch invocation', () => {
      gameUI.fsmPhase = 'STOPPED';
      gameUI.startMatch();
      expect(gameUI.fsmPhase).toBe('PLAYING');
      expect(gameUI.matchPhase).toBe(2);
    });
  });

  describe('5. HUD Keyboard Access, Voice Labels & Focus Management (WCAG 2.2)', () => {
    beforeEach(() => {
      gameUI.currentScreen = 'IN_GAME';
      gameUI.fsmPhase = 'PLAYING';
      gameUI.matchPhase = 2;
      gameUI.activeModal = 'NONE';
      gameUI.isHudEditorOpen = false;
      gameUI.isTutorialMode = false;
      gameUI.isHost = true;
      gameUI.isAdmin = true;
      gameUI.localPlayerId = 1;
      gameUI.activeGoalScorerId = 1;
      gameUI.showNetDebug = false;
      gameUI.showVarMonitor = false;
      gameUI.isAudioMuted = false;
      gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
      (matchRecorder as any).isRecording = false;
    });

    afterEach(() => {
      gameUI.showNetDebug = false;
      gameUI.showVarMonitor = false;
      gameUI.activeModal = 'NONE';
      gameUI.isAudioMuted = false;
      gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
      (matchRecorder as any).isRecording = false;
    });

    it('exposes zero HUD buttons with tabindex="-1" across desktop and mobile states', async () => {
      gameUI.matchPhase = 3.5;
      gameUI.showNetDebug = true;
      gameUI.showVarMonitor = true;
      const desktopView = render(InGameHUD);
      const desktopButtons = desktopView.container.querySelectorAll('button');
      expect(desktopButtons.length).toBeGreaterThan(0);
      expect(desktopView.container.querySelectorAll('button[tabindex="-1"]').length).toBe(0);
      desktopView.unmount();

      gameUI.setViewportEnvironment(844, 390, true, false, true, true);
      gameUI.matchPhase = 2;
      const mobileCollapsedView = render(InGameHUD);
      expect(mobileCollapsedView.container.querySelectorAll('button[tabindex="-1"]').length).toBe(
        0
      );
      const toggleChatBtn = mobileCollapsedView.container.querySelector('#btn-mobile-chat-toggle');
      expect(toggleChatBtn).not.toBeNull();
      await fireEvent.click(toggleChatBtn!);
      expect(mobileCollapsedView.container.querySelectorAll('button[tabindex="-1"]').length).toBe(
        0
      );
      mobileCollapsedView.unmount();
    });

    it('aligns #btn-hud-record aria-label with visible REC/GRABANDO text and sets aria-pressed on toggle buttons', () => {
      (matchRecorder as any).isRecording = false;
      const idleView = render(InGameHUD);
      const idleRecBtn = idleView.container.querySelector('#btn-hud-record');
      expect(idleRecBtn?.getAttribute('aria-label')).toBe('REC: Iniciar grabación');
      expect(idleRecBtn?.getAttribute('aria-label')?.startsWith('REC')).toBe(true);
      expect(idleRecBtn?.getAttribute('aria-pressed')).toBe('false');

      const audioBtn = idleView.container.querySelector('#btn-audio-toggle');
      expect(audioBtn?.getAttribute('aria-pressed')).toBe('false');
      idleView.unmount();

      (matchRecorder as any).isRecording = true;
      gameUI.isAudioMuted = true;
      gameUI.setViewportEnvironment(844, 390, true, false, true, true);
      gameUI.fsmPhase = 'PAUSED';
      gameUI.matchPhase = 2.1;

      const activeView = render(InGameHUD);
      const activeRecBtn = activeView.container.querySelector('#btn-hud-record');
      expect(activeRecBtn?.getAttribute('aria-label')).toBe('GRABANDO: Detener grabación');
      expect(activeRecBtn?.getAttribute('aria-label')?.startsWith('GRABANDO')).toBe(true);
      expect(activeRecBtn?.getAttribute('aria-pressed')).toBe('true');

      const activeAudioBtn = activeView.container.querySelector('#btn-audio-toggle');
      expect(activeAudioBtn?.getAttribute('aria-pressed')).toBe('true');

      const pauseBtn = activeView.container.querySelector('#btn-hud-pause');
      expect(pauseBtn?.getAttribute('aria-pressed')).toBe('true');
      activeView.unmount();
    });

    it('blurs HUD controls on pointer click (detail > 0) while preserving focus on keyboard click (detail === 0)', async () => {
      const view = render(InGameHUD);
      const audioBtn = view.container.querySelector('#btn-audio-toggle') as HTMLButtonElement;
      expect(audioBtn).not.toBeNull();

      audioBtn.focus();
      expect(document.activeElement).toBe(audioBtn);

      // Keyboard / AT click reports detail === 0 and must keep focus
      await fireEvent(
        audioBtn,
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 })
      );
      expect(gameUI.isAudioMuted).toBe(true);
      expect(document.activeElement).toBe(audioBtn);

      // Pointer click reports detail >= 1 and must blur back to pitch
      await fireEvent(
        audioBtn,
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
      );
      expect(gameUI.isAudioMuted).toBe(false);
      expect(document.activeElement).not.toBe(audioBtn);
      view.unmount();
    });

    it('guards global Enter chat focus so focused HUD buttons are not blurred or hijacked', async () => {
      const view = render(InGameHUD);
      const audioBtn = view.container.querySelector('#btn-audio-toggle') as HTMLButtonElement;
      const chatInput = view.container.querySelector('.chat-text-input') as HTMLInputElement;
      expect(audioBtn).not.toBeNull();
      expect(chatInput).not.toBeNull();

      // When a HUD button has focus, Enter should not blur it or hijack focus to chat
      audioBtn.focus();
      const btnEnter = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(btnEnter);
      expect(btnEnter.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(audioBtn);

      // When body has focus (gameplay), Enter focuses the chat input
      audioBtn.blur();
      const bodyEnter = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(bodyEnter);
      expect(bodyEnter.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(chatInput);
      view.unmount();
    });

    it('gates gameplay keys on HUD focus, allows Shift+Tab into HUD, and returns focus to canvas on Escape', () => {
      const canvas = document.createElement('canvas');
      canvas.tabIndex = -1;
      document.body.appendChild(canvas);

      const hudButton = document.createElement('button');
      hudButton.type = 'button';
      hudButton.textContent = 'Audio';
      document.body.appendChild(hudButton);

      const ctx = {
        canvasEl: canvas,
        renderer: { focusBallOnly: false },
        engine: null,
        sharedSimSync: null,
        currSnapshot: { phase: MatchPhase.PLAYING, discs: [] }
      } as unknown as PlaySessionContext;

      const controller = createPlayInputController(ctx);
      try {
        // Hold Space while canvas/body has focus -> kick active
        canvas.focus();
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
        expect(
          (controller.computeLocalPlayerInput(false).inputMask ?? 0) & INPUT_FLAG_KICK
        ).toBeTruthy();

        // Focusing a HUD button releases held gameplay inputs
        hudButton.focus();
        hudButton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        expect((controller.computeLocalPlayerInput(false).inputMask ?? 0) & INPUT_FLAG_KICK).toBe(
          0
        );

        // Pressing Space while HUD button has focus does not dispatch gameplay kick
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
        expect((controller.computeLocalPlayerInput(false).inputMask ?? 0) & INPUT_FLAG_KICK).toBe(
          0
        );

        // Pressing Escape while HUD button has focus blurs it back to canvas without opening room menu
        const toggleRoomMenuSpy = vi.spyOn(gameUI, 'toggleRoomMenu');
        const escEvent = new KeyboardEvent('keydown', {
          code: 'Escape',
          key: 'Escape',
          bubbles: true,
          cancelable: true
        });
        window.dispatchEvent(escEvent);
        expect(escEvent.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(canvas);
        expect(toggleRoomMenuSpy).not.toHaveBeenCalled();

        // Shift+Tab from canvas skips preventDefault so keyboard users can enter HUD
        const shiftTabEvent = new KeyboardEvent('keydown', {
          code: 'Tab',
          key: 'Tab',
          shiftKey: true,
          bubbles: true,
          cancelable: true
        });
        window.dispatchEvent(shiftTabEvent);
        expect(shiftTabEvent.defaultPrevented).toBe(false);

        // Plain Tab from canvas still calls preventDefault for focusBall
        const tabEvent = new KeyboardEvent('keydown', {
          code: 'Tab',
          key: 'Tab',
          shiftKey: false,
          bubbles: true,
          cancelable: true
        });
        window.dispatchEvent(tabEvent);
        expect(tabEvent.defaultPrevented).toBe(true);

        toggleRoomMenuSpy.mockRestore();
      } finally {
        controller.destroy();
        hudButton.remove();
        canvas.remove();
      }
    });
  });
});
