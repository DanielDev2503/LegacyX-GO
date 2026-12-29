// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import { gameUI, type PlayerStatEntry } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { matchRecorder } from '../../src/recorder/MatchRecorder.svelte.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import ReplayViewerModal from '../../src/ui/modals/ReplayViewerModal.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import PostMatchCarousel from '../../src/ui/hud/PostMatchCarousel.svelte';

function makePlayerStat(
  overrides: Partial<PlayerStatEntry> & { nickname: string; team: 'red' | 'blue' }
): PlayerStatEntry {
  return {
    goals: 0,
    assists: 0,
    saves: 0,
    touches: 12,
    shots: 4,
    passes: 6,
    points: 100,
    isMvp: false,
    ...overrides
  };
}

function makeFakeJwt(expOffsetSec = 3600): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expOffsetSec })
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('UI Fixes: Replay Modal Overlay, Golden Goal Ball Icon, Goal Banner, Ball Skins & HUD/PostMatch Parity', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.fsmPhase = 'PLAYING';
    gameUI.matchPhase = 2;
    gameUI.closeModal();
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.isPracticeMode = false;
    gameUI.roomType = 'casual';
    gameUI.activeRoomName = 'Arena Cyber-Pitch';
    gameUI.matchId = 'TEST01';
    gameUI.nickname = 'CyberHost';
    gameUI.localPlayerId = 1;
    gameUI.timeLimit = 3;
    gameUI.matchTimerSeconds = 0;
    gameUI.redScore = 2;
    gameUI.blueScore = 1;
    gameUI.isGoldenGoal = false;
    gameUI.activeBanner = { kind: 'NONE' };
    gameUI.currentSlidingEvent = null;
    (gameUI as any).slidingEventQueue = [];
    gameUI.showPostMatchCarousel = false;
    gameUI.postMatchSlide = 0;
    gameUI.redTeamStats = [];
    gameUI.blueTeamStats = [];
    gameUI.lastMatchStats = null;
    gameUI.mvp = null;
    gameUI.rosterPlayers = [
      {
        id: 1,
        peerId: 'p1',
        name: 'CyberHost',
        nickname: 'CyberHost',
        team: 'red',
        avatar: 'CH',
        isAdmin: true,
        isHost: true,
        ping: 0
      },
      {
        id: 2,
        peerId: 'p2',
        name: 'Striker',
        nickname: 'Striker',
        team: 'blue',
        avatar: 'ST',
        isAdmin: false,
        isHost: false,
        ping: 20
      }
    ];
    gameUI.players = [...gameUI.rosterPlayers];
    gameUI.activeSettingsTab = 'controls';
    gameUI.settings.ballMode = 'texture';
    gameUI.settings.ballSkin = 'classic';

    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.id = '';
    userProfile.username = '';
    userProfile.displayName = '';
    userProfile.nameChanged = false;
    userProfile.email = '';
    userProfile.jwt = '';
    userProfile.refreshToken = '';
    userProfile.role = 'jugador';
    userProfile.isVerified = false;
    userProfile.elo = 1000;
    userProfile.userReplays = [];
    userProfile.authError = null;
    userProfile.stats = {
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      mvpCount: 0
    };

    if (matchRecorder.isRecording) {
      matchRecorder.stop();
    }
    matchRecorder.dismissPrompt();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('Item 4: ReplayViewerModal dialog structure & interactive controls', () => {
    it('renders dialog backdrop, aria-modal semantics, replay shell, and close button', () => {
      const { container, getByRole } = render(ReplayViewerModal);
      const dialog = getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(container.querySelector('.modal-backdrop')).not.toBeNull();
      expect(container.querySelector('.replay-shell')).not.toBeNull();
      expect(container.querySelector('.close-btn')).not.toBeNull();
    });
  });

  describe('Item 2: Golden Goal metallic gold ball SVG and icon-only replay button while keeping 30s warning glow', () => {
    it('InGameHUD keeps 30s warning pulse and renders ONLY metallic gold ball SVG (matching ballDesigns gold) when Golden Goal activates', () => {
      gameUI.timeLimit = 3;
      gameUI.matchTimerSeconds = 155; // 25s remaining
      gameUI.isGoldenGoal = false;

      const warnView = render(InGameHUD);
      expect(warnView.container.querySelector('.is-warning-30s')).not.toBeNull();
      warnView.unmount();

      gameUI.isGoldenGoal = true;
      const ggView = render(InGameHUD);
      expect(ggView.container.querySelector('.glowing-ball-svg')).not.toBeNull();
      expect(ggView.container.innerHTML).toContain('#FEF9C3');
      expect(ggView.container.innerHTML).toContain('#FACC15');
      expect(ggView.container.innerHTML).toContain('#CA8A04');
      expect(ggView.container.innerHTML).toContain('#713F12');
      expect(ggView.container.innerHTML).toContain('#451A03');
      expect(ggView.container.innerHTML).toContain('#854D0E');
      expect(ggView.container.querySelector('.golden-goal-floating-badge')).toBeNull();
      expect(ggView.container.textContent).not.toMatch(/GOL DE ORO/i);
      ggView.unmount();
    });

    it('InGameHUD #btn-hud-replays renders icon-only play SVG without visible label span', () => {
      const { container } = render(InGameHUD);
      const btn = container.querySelector('#btn-hud-replays');
      expect(btn).not.toBeNull();
      expect(btn?.querySelector('.replay-btn-svg')).not.toBeNull();
      expect(btn).toHaveAttribute('title', 'Ver Repeticiones guardadas');
      expect(btn).toHaveAttribute('aria-label', 'Ver Repeticiones');
      expect(container.querySelector('.replay-label')).toBeNull();
      expect(btn?.textContent?.trim()).toBe('');
    });
  });

  describe('Item 5: Goal banner keeps team, scorer, assister & ball speed (km/h) and removes Power/Curve pills', () => {
    it('InGameHUD GOAL banner keeps speedKmh, scorer & assister while omitting POTENCIA +30 / EFECTO +30 pills', () => {
      gameUI.applyMatchBanner({
        kind: 'GOAL',
        scoringTeam: 'red',
        scorerName: 'Striker',
        assisterName: 'CyberHost',
        isOwnGoal: false,
        speedKmh: 128,
        isPower: true,
        isCurve: true
      });

      const { container } = render(InGameHUD);
      expect(container.querySelector('#hud-banner-goal')).not.toBeNull();
      expect(container.textContent).toContain('¡GOOOOL DE');
      expect(container.textContent).toContain('Striker');
      expect(container.textContent).toContain('CyberHost');
      expect(container.textContent).toContain('128 km/h');
      expect(container.querySelector('.goal-speed-pill')).not.toBeNull();
      expect(container.textContent).not.toContain('POTENCIA +30');
      expect(container.textContent).not.toContain('EFECTO +30');
      expect(container.querySelector('.goal-bonus-pill')).toBeNull();
    });

    it('InGameHUD own-goal banner keeps Autogol credit & speed without power/curve bonus pills', () => {
      gameUI.applyMatchBanner({
        kind: 'GOAL',
        scoringTeam: 'blue',
        scorerName: 'Keeper',
        isOwnGoal: true,
        speedKmh: 94,
        isPower: true,
        isCurve: true
      });

      const { container } = render(InGameHUD);
      expect(container.textContent).toContain('Autogol de:');
      expect(container.textContent).toContain('Keeper');
      expect(container.textContent).toContain('94 km/h');
      expect(container.textContent).not.toContain('POTENCIA +30');
      expect(container.textContent).not.toContain('EFECTO +30');
    });
  });

  describe('Item 7: Ball customization removes "Sólido" from "Diseño" while preserving "Color sólido"', () => {
    it('renders Clásico, Retro, Neón, Cyber, Oro under Diseño and omits Sólido pattern card', () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      gameUI.activeSettingsTab = 'visual';
      gameUI.settings.ballMode = 'texture';

      const { container } = render(SettingsModal);
      expect(container.textContent).toContain('Diseño');
      expect(container.textContent).toContain('Color sólido');

      const grid = container.querySelector('.ball-cards-grid');
      expect(grid).not.toBeNull();
      const gridText = grid!.textContent || '';
      expect(gridText).toContain('Clásico');
      expect(gridText).toContain('Retro');
      expect(gridText).toContain('Neón');
      expect(gridText).toContain('Cyber');
      expect(gridText).toContain('Oro');
      expect(gridText).not.toContain('Sólido');
    });
  });

  describe('Items 1 & 6: Sliding score events, PostMatchCarousel Stats visibility & SettingsModal Account reactivity', () => {
    it('InGameHUD renders sliding score events consistently for Host, Non-Host, Casual, Ranked, 1v0, and Practice', () => {
      const scenarios = [
        {
          name: 'Host Casual',
          isHost: true,
          isPracticeMode: false,
          mode: 'casual' as const,
          playerCount: 2
        },
        {
          name: 'Non-Host Ranked',
          isHost: false,
          isPracticeMode: false,
          mode: 'ranked' as const,
          playerCount: 2
        },
        {
          name: '1v0 Solo',
          isHost: true,
          isPracticeMode: false,
          mode: 'casual' as const,
          playerCount: 1
        },
        {
          name: 'Entrenamiento Practice',
          isHost: true,
          isPracticeMode: true,
          mode: 'casual' as const,
          playerCount: 1
        }
      ];

      for (const sc of scenarios) {
        gameUI.isHost = sc.isHost;
        gameUI.isPracticeMode = sc.isPracticeMode;
        gameUI.roomType = sc.mode;
        gameUI.players =
          sc.playerCount === 1 ? [gameUI.rosterPlayers[0]!] : [...gameUI.rosterPlayers];
        (gameUI as any).slidingEventQueue = [
          { id: 101, eventType: 'ATAPA', pointsText: '+20', team: 'red', color: '#ff4757' }
        ];

        const view = render(InGameHUD);
        expect(
          view.container.querySelector('.hud-sliding-event-container'),
          sc.name
        ).not.toBeNull();
        expect(view.container.querySelector('.hud-sliding-event-card'), sc.name).not.toBeNull();
        expect(view.container.textContent, sc.name).toContain('ATAPA');
        expect(view.container.textContent, sc.name).toContain('+20');
        view.unmount();
      }
    });

    it('PostMatchCarousel displays Stats slide and anchors floating navigation buttons inside stage bounds across modes & roles', () => {
      const scenarios = [
        { name: 'Host Casual', isHost: true, isPracticeMode: false, mode: 'casual' as const },
        { name: 'Non-Host Ranked', isHost: false, isPracticeMode: false, mode: 'ranked' as const },
        {
          name: 'Entrenamiento Practice',
          isHost: true,
          isPracticeMode: true,
          mode: 'casual' as const
        }
      ];

      gameUI.redScore = 4;
      gameUI.blueScore = 2;
      gameUI.redTeamStats = [
        makePlayerStat({ nickname: 'CyberHost', team: 'red', goals: 3, points: 320, isMvp: true })
      ];
      gameUI.blueTeamStats = [
        makePlayerStat({ nickname: 'Striker', team: 'blue', goals: 2, points: 210 })
      ];
      gameUI.mvp = { nickname: 'CyberHost', team: 'red', points: 320, goals: 3, assists: 0 };

      for (const sc of scenarios) {
        gameUI.showPostMatchCarousel = true;
        gameUI.isHost = sc.isHost;
        gameUI.isPracticeMode = sc.isPracticeMode;
        gameUI.roomType = sc.mode;

        const view = render(PostMatchCarousel);
        expect(view.container.querySelector('#slide-stats'), sc.name).not.toBeNull();
        expect(view.container.querySelector('#post-score-red'), sc.name).not.toBeNull();
        expect(view.container.querySelector('#post-score-blue'), sc.name).not.toBeNull();
        expect(view.container.querySelector('.slide-card-stage'), sc.name).not.toBeNull();
        expect(view.container.textContent, sc.name).toContain('CyberHost');
        expect(view.container.textContent, sc.name).toContain('Striker');
        expect(view.container.querySelector('#btn-goto-menu'), sc.name).not.toBeNull();
        expect(view.container.querySelector('#btn-goto-stats'), sc.name).not.toBeNull();
        view.unmount();
      }
    });

    it('SettingsModal Account tab reflects userProfile.username and nameChanged lock state before and after changeUsernameOnce', async () => {
      (gameUI as any).activeSettingsTab = 'account';
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.id = 'user-abc';
      userProfile.username = 'RookieOne';
      userProfile.displayName = 'RookieOne';
      userProfile.nameChanged = false;
      userProfile.email = 'rookie@legacyx.gg';
      userProfile.jwt = makeFakeJwt(3600);

      const beforeView = render(SettingsModal);
      expect(beforeView.container.textContent).toContain('RookieOne');
      expect(beforeView.container.querySelector('#new-username-input')).not.toBeNull();
      expect(beforeView.container.querySelector('.name-locked-notice')).toBeNull();
      beforeView.unmount();

      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string | URL | Request) => {
          const target = String(url);
          if (target.includes('/rpc/change_username_once')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                success: true,
                username: 'CampeonPro',
                display_name: 'CampeonPro',
                name_changed: true
              })
            };
          }
          return {
            ok: true,
            status: 200,
            json: async () => []
          };
        })
      );
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn()
      });

      const ok = await userProfile.changeUsernameOnce('CampeonPro');
      expect(ok).toBe(true);
      expect(userProfile.username).toBe('CampeonPro');
      expect(userProfile.nameChanged).toBe(true);

      const afterView = render(SettingsModal);
      expect(afterView.container.textContent).toContain('CampeonPro');
      expect(afterView.container.querySelector('.name-locked-notice')).not.toBeNull();
      expect(afterView.container.querySelector('#new-username-input')).toBeNull();
      afterView.unmount();
    });
  });
});
