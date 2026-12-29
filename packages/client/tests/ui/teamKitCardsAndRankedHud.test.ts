// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import {
  gameUI,
  type PlayerStatEntry,
  type TeamKitConfig
} from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { getKitPatternCss, KIT_PATTERNS } from '../../src/ui/utils/kitPatterns.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import PostMatchCarousel from '../../src/ui/hud/PostMatchCarousel.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';

function makeKit(overrides: Partial<TeamKitConfig> = {}): TeamKitConfig {
  return {
    name: 'Equipo Prueba',
    tag: 'PRB',
    primaryColor: '#e11d48',
    secondaryColor: '#facc15',
    tertiaryColor: '#111827',
    outlineColor: '#000000',
    hasOutline: true,
    outline: true,
    pattern: 'vertical',
    ...overrides
  };
}

function makePlayerStat(
  overrides: Partial<PlayerStatEntry> & { nickname: string; team: 'red' | 'blue' }
): PlayerStatEntry {
  return {
    goals: 1,
    assists: 0,
    saves: 2,
    shots: 3,
    passes: 5,
    points: 190,
    isMvp: false,
    ...overrides
  };
}

describe('Team Kit Cards, World Cup Scoreboard, Goal Replay HUD & Ranked Room Card', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.fsmPhase = 'PLAYING';
    gameUI.matchPhase = 2;
    gameUI.closeModal();
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.isPracticeMode = false;
    gameUI.roomType = 'casual';
    gameUI.activeRoomName = 'Copa Nocturna';
    gameUI.matchId = 'WC2026';
    gameUI.localPlayerId = 1;
    gameUI.nickname = 'CapRojo';
    gameUI.timeLimit = 3;
    gameUI.matchTimerSeconds = 45;
    gameUI.matchTimeFormatted = '00:45';
    gameUI.redScore = 2;
    gameUI.blueScore = 1;
    gameUI.isGoldenGoal = false;
    gameUI.activeBanner = { kind: 'NONE' };
    (gameUI as any).activeGoalScorerId = null;
    (gameUI as any).slidingEventQueue = [];
    gameUI.showPostMatchCarousel = false;
    gameUI.redKitVariant = 'home';
    gameUI.blueKitVariant = 'away';
    (gameUI.settings as any).scoreboardDesign = 'original';

    const redKit = makeKit({
      name: 'Atletico',
      tag: 'ATL',
      primaryColor: '#dc2626',
      secondaryColor: '#ffffff',
      tertiaryColor: '#fde047',
      pattern: 'vertical',
      hasOutline: true,
      outline: true
    });
    const blueKit = makeKit({
      name: 'Inter',
      tag: 'INT',
      primaryColor: '#1d4ed8',
      secondaryColor: '#0f172a',
      tertiaryColor: '#38bdf8',
      pattern: 'hoop',
      hasOutline: false,
      outline: false
    });

    gameUI.rosterPlayers = [
      {
        id: 1,
        peerId: 'p1',
        name: 'CapRojo',
        nickname: 'CapRojo',
        team: 'red',
        avatar: 'CR',
        isAdmin: true,
        isHost: true,
        ping: 0,
        localKit: redKit,
        kit: redKit
      },
      {
        id: 2,
        peerId: 'p2',
        name: 'CapAzul',
        nickname: 'CapAzul',
        team: 'blue',
        avatar: 'CA',
        isAdmin: false,
        isHost: false,
        ping: 20,
        visitorKit: blueKit,
        kit: blueKit
      }
    ];
    gameUI.players = [...gameUI.rosterPlayers];
    gameUI.redTeamStats = [makePlayerStat({ nickname: 'CapRojo', team: 'red', isCaptain: true })];
    gameUI.blueTeamStats = [makePlayerStat({ nickname: 'CapAzul', team: 'blue', isCaptain: true })];
    gameUI.lastMatchStats = {
      redScore: 2,
      blueScore: 1,
      matchDuration: 180,
      winner: 'red',
      winnerTeamName: 'Atletico',
      redTeamName: 'Atletico',
      blueTeamName: 'Inter',
      redAcronym: 'ATL',
      blueAcronym: 'INT',
      mvpPlayerId: 1,
      mvpName: 'CapRojo',
      mvpScore: gameUI.redTeamStats[0]!.points,
      players: [...gameUI.redTeamStats, ...gameUI.blueTeamStats]
    };

    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
  });

  describe('1. Top-Left Room Card Yellow on Ranked (InGameHUD)', () => {
    it('adds .is-ranked and yellow RANKED badge when roomType is ranked and not practice mode', () => {
      gameUI.roomType = 'ranked';
      gameUI.isPracticeMode = false;

      const rankedView = render(InGameHUD);
      expect(rankedView.container.querySelector('.top-card-left.is-ranked')).not.toBeNull();
      expect(rankedView.container.textContent).toContain('RANKED');
      rankedView.unmount();

      (gameUI.settings as any).scoreboardDesign = 'wc2026';
      const wcView = render(InGameHUD);
      expect(wcView.container.querySelector('.top-card-left.is-ranked')).not.toBeNull();
      expect(wcView.container.querySelector('[data-design="wc2026"]')).not.toBeNull();
      wcView.unmount();
    });

    it('omits .is-ranked in casual rooms and practice mode', () => {
      gameUI.roomType = 'casual';
      gameUI.isPracticeMode = false;
      const casualView = render(InGameHUD);
      expect(casualView.container.querySelector('.top-card-left.is-ranked')).toBeNull();
      casualView.unmount();

      gameUI.roomType = 'ranked';
      gameUI.isPracticeMode = true;
      const practiceView = render(InGameHUD);
      expect(practiceView.container.querySelector('.top-card-left.is-ranked')).toBeNull();
      practiceView.unmount();
    });
  });

  describe('2. World Cup / Original Scoreboard Integration (InGameHUD)', () => {
    it('delegates top-center scoreboard to MatchScoreboard and keeps 30s pulse + Golden Goal gold ball SVG', () => {
      (gameUI.settings as any).scoreboardDesign = 'wc2010';
      const wcView = render(InGameHUD);
      expect(wcView.container.querySelector('[data-design="wc2010"]')).not.toBeNull();
      expect(wcView.container.querySelector('.scoreboard-main-row')).toBeNull();
      expect(wcView.container.textContent).toContain('00:45');
      wcView.unmount();

      gameUI.timeLimit = 3;
      gameUI.matchTimerSeconds = 160; // 20s left
      gameUI.isGoldenGoal = false;
      const warnView = render(InGameHUD);
      expect(warnView.container.querySelector('.is-warning-30s')).not.toBeNull();
      warnView.unmount();

      gameUI.isGoldenGoal = true;
      const ggView = render(InGameHUD);
      expect(ggView.container.querySelector('.glowing-ball-svg')).not.toBeNull();
      expect(ggView.container.innerHTML).toContain('#FEF9C3');
      expect(ggView.container.innerHTML).toContain('#FACC15');
      ggView.unmount();
    });
  });

  describe('3. Goal Replay HUD Indicator & Scorer-Only Enter Skip Hint', () => {
    it('renders REPETICIÓN DEL GOL during phase 3.5 and shows Enter skip hint only for the goal scorer', () => {
      gameUI.matchPhase = 3.5;
      gameUI.localPlayerId = 1;
      (gameUI as any).activeGoalScorerId = 1;

      const scorerView = render(InGameHUD);
      expect(scorerView.container.textContent).toContain('REPETICIÓN DEL GOL');
      expect(scorerView.container.textContent).toContain('Pulsa ENTER para saltar');
      scorerView.unmount();

      gameUI.localPlayerId = 2;
      const otherView = render(InGameHUD);
      expect(otherView.container.textContent).toContain('REPETICIÓN DEL GOL');
      expect(otherView.container.textContent).not.toContain('Pulsa ENTER para saltar');
      otherView.unmount();

      gameUI.matchPhase = 2;
      const playingView = render(InGameHUD);
      expect(playingView.container.textContent).not.toContain('REPETICIÓN DEL GOL');
      expect(playingView.container.textContent).not.toContain('Pulsa ENTER para saltar');
      playingView.unmount();
    });
  });

  describe('4. Real Team Jersey Patterns Across VS Banner, PostMatchCarousel & TeamSelectModal', () => {
    it('renders getKitPatternCss / KitPatternBadge across all 8 patterns in InGameHUD, PostMatchCarousel, and TeamSelectModal', () => {
      const patterns = [
        'solid',
        'vertical',
        'hoop',
        'vertical_stripe',
        'diagonal_right',
        'diagonal_left',
        'halves',
        'checkerboard'
      ] as const;
      expect(KIT_PATTERNS.length).toBeGreaterThanOrEqual(8);

      for (const pattern of patterns) {
        const kit = makeKit({
          pattern,
          tertiaryColor: '#fde047',
          hasOutline: true,
          outline: true
        });
        const css = getKitPatternCss(kit);
        expect(css).toBeTruthy();

        gameUI.rosterPlayers[0].localKit = kit;
        gameUI.rosterPlayers[0].kit = kit;
        gameUI.activeBanner = { kind: 'VS' };

        const hudView = render(InGameHUD);
        expect(hudView.container.querySelector('.vs-team-tag')).not.toBeNull();
        expect(hudView.container.innerHTML.toLowerCase()).toContain('fde047');
        hudView.unmount();
      }

      gameUI.activeBanner = {
        kind: 'GOAL',
        scoringTeam: 'red',
        scorerName: 'CapRojo'
      };
      const goalView = render(InGameHUD);
      expect(goalView.container.querySelector('.goal-accent-strip')).not.toBeNull();
      expect(goalView.container.querySelector('.kit-pattern-badge')).not.toBeNull();
      goalView.unmount();

      gameUI.activeBanner = {
        kind: 'VICTORY',
        winner: 'red',
        redScore: 2,
        blueScore: 1
      };
      const victoryView = render(InGameHUD);
      expect(victoryView.container.querySelector('.victory-score-strip')).not.toBeNull();
      expect(victoryView.container.querySelector('.kit-pattern-badge')).not.toBeNull();
      victoryView.unmount();

      gameUI.showPostMatchCarousel = true;
      const carouselView = render(PostMatchCarousel);
      expect(carouselView.container.querySelector('.stats-acronym-badge')).not.toBeNull();
      expect(carouselView.container.querySelector('.captain-bicolor-header')).not.toBeNull();
      carouselView.unmount();

      gameUI.matchPhase = 0;
      gameUI.hasCompletedMatch = true;
      gameUI.activeSlide = 'STATS';
      gameUI.activeModal = 'STATS';
      const modalView = render(TeamSelectModal);
      expect(modalView.container.querySelector('.stats-acronym-badge')).not.toBeNull();
      expect(modalView.container.querySelector('.captain-bicolor-header')).not.toBeNull();
      modalView.unmount();
    });
  });
});
