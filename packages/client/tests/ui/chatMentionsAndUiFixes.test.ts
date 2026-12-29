// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
import {
  applyMentionCandidate,
  findActiveMentionToken,
  getMentionCandidates,
  segmentChatMentions
} from '../../src/ui/utils/chatMentions.js';
import { gameUI, type PlayerStatEntry } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { matchRecorder } from '../../src/recorder/MatchRecorder.svelte.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import PhysicsModal from '../../src/ui/modals/PhysicsModal.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';

describe('Task 5: Chat Mentions, HUD Polish, Stats Redesign, Lobby & Account Tab', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.fsmPhase = 'PLAYING';
    gameUI.matchPhase = 2;
    gameUI.activeModal = 'NONE';
    gameUI.nickname = 'CyberHost';
    gameUI.timeLimit = 3;
    gameUI.matchTimerSeconds = 0;
    gameUI.isGoldenGoal = false;
    gameUI.currentSlidingEvent = null;
    (gameUI as any).slidingEventQueue = undefined;
    gameUI.chatMessages = [];
    gameUI.settings.chatOpacity = 0.95;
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
      },
      {
        id: 3,
        peerId: 'p3',
        name: 'Keeper',
        nickname: 'Keeper',
        team: 'red',
        avatar: 'KP',
        isAdmin: false,
        isHost: false,
        ping: 25
      }
    ];
    gameUI.players = [...gameUI.rosterPlayers];
    gameUI.hasCompletedMatch = false;
    gameUI.lastMatchStats = null;
    gameUI.redTeamStats = [];
    gameUI.blueTeamStats = [];
    gameUI.mvp = null;
    gameUI.rooms = [];
    gameUI.lobbyError = null;
    gameUI.activeSettingsTab = 'controls';

    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.username = '';
    userProfile.email = '';
    userProfile.role = 'jugador';
    userProfile.isVerified = false;
    userProfile.elo = 1000;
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
    (matchRecorder as any).hasRecordedClip = false;
  });

  describe('Items 1 & 2: chatMentions self-exclusion, single-whitespace termination & sender awareness', () => {
    it('closes active mention token as soon as query contains any whitespace (including single space)', () => {
      const active = findActiveMentionToken('Hola @cy', 8);
      expect(active).toEqual({ start: 5, end: 8, query: 'cy' });

      const applied = applyMentionCandidate('Hola @cy', active!, 'Striker');
      expect(applied.nextText).toBe('Hola @Striker ');
      expect(findActiveMentionToken(applied.nextText, applied.nextCursor)).toBeNull();
      expect(findActiveMentionToken('@Striker ', 9)).toBeNull();
      expect(findActiveMentionToken('hola @a\tb', 8)).toBeNull();
    });

    it('excludes local player from mention candidates when excludeNickname is provided', () => {
      const roster = [
        { name: 'CyberHost', team: 'red' },
        { name: 'Striker', team: 'blue' }
      ];
      const candidates = getMentionCandidates('', roster, 'cyberhost');
      expect(candidates.map((c) => c.handle)).toEqual(['all', 'Striker']);
    });

    it('does not mark own sent messages as isSelf while marking incoming mentions and keeping @all flag', () => {
      const ownSegs = segmentChatMentions(
        'Aviso para @CyberHost y @all',
        'CyberHost',
        ['CyberHost', 'Striker'],
        'CyberHost'
      );
      const ownMentions = ownSegs.filter((s) => s.kind === 'mention');
      expect(ownMentions).toHaveLength(2);
      expect(ownMentions[0]).toMatchObject({ value: '@CyberHost', isSelf: false, isAll: false });
      expect(ownMentions[1]).toMatchObject({ value: '@all', isSelf: false, isAll: true });

      const peerSegs = segmentChatMentions(
        'Pase @CyberHost o @all!',
        'CyberHost',
        ['CyberHost', 'Striker'],
        'Striker'
      );
      const peerMentions = peerSegs.filter((s) => s.kind === 'mention');
      expect(peerMentions[0]).toMatchObject({ value: '@CyberHost', isSelf: true, isAll: false });
      expect(peerMentions[1]).toMatchObject({ value: '@all', isSelf: true, isAll: true });
    });

    it('InGameHUD marks peer mentions as is-self while leaving own sent mentions unmarked', () => {
      gameUI.chatMessages = [
        { id: 'm1', sender: 'CyberHost', team: 'RED', text: 'Yo @CyberHost probando' },
        { id: 'm2', sender: 'Striker', team: 'BLUE', text: 'Oye @CyberHost pasa' }
      ];
      const { container } = render(InGameHUD);
      const pills = Array.from(container.querySelectorAll('.chat-mention-pill'));
      expect(pills.length).toBe(2);
      expect(pills[0]!.classList.contains('is-self')).toBe(false);
      expect(pills[1]!.classList.contains('is-self')).toBe(true);
      expect(pills[1]!.textContent).toContain('@CyberHost');
    });
  });

  describe('Items 6, 8, 9, 10, 14, 18, 19, 23, 24: InGameHUD fixes', () => {
    it('Item 6: renders sliding event cards without .event-player and supports stacked queue', () => {
      (gameUI as any).slidingEventQueue = [
        {
          id: 'e1',
          playerName: 'CyberHost',
          eventType: 'GOL',
          pointsText: '+100 PTS',
          color: '#22c55e',
          team: 'red',
          timestamp: 1
        },
        {
          id: 'e2',
          playerName: 'CyberHost',
          eventType: 'PASE',
          pointsText: '+10 PTS',
          color: '#00e5ff',
          team: 'red',
          timestamp: 2
        }
      ];

      const { container } = render(InGameHUD);
      expect(container.querySelectorAll('.hud-sliding-event-card').length).toBeGreaterThanOrEqual(
        2
      );
      expect(container.querySelector('.event-badge')).not.toBeNull();
      expect(container.querySelector('.event-points')).not.toBeNull();
      expect(container.querySelector('.event-player')).toBeNull();
    });

    it('Item 8: normalizes slider chatOpacity (10..100 -> 0.1..1.0, min 0.05)', () => {
      gameUI.settings.chatOpacity = 40;
      const view40 = render(InGameHUD);
      expect(view40.container.innerHTML).toContain('--chat-opacity: 0.4');
      view40.unmount();

      gameUI.settings.chatOpacity = 0;
      const viewMin = render(InGameHUD);
      expect(viewMin.container.innerHTML).toContain('--chat-opacity: 0.05');
      viewMin.unmount();

      gameUI.settings.chatOpacity = 0.75;
      const viewDec = render(InGameHUD);
      expect(viewDec.container.innerHTML).toContain('--chat-opacity: 0.75');
      viewDec.unmount();
    });

    it('Item 9: activates 30s warning glow in both KICKOFF (1) and PLAYING (2) and renders Golden Goal badge', () => {
      gameUI.timeLimit = 1; // 60 seconds
      gameUI.matchTimerSeconds = 40; // 20s left
      gameUI.isGoldenGoal = false;

      gameUI.matchPhase = 1;
      const kickoffView = render(InGameHUD);
      expect(kickoffView.container.querySelector('.is-warning-30s')).not.toBeNull();
      kickoffView.unmount();

      gameUI.matchPhase = 2;
      const playView = render(InGameHUD);
      expect(playView.container.querySelector('.is-warning-30s')).not.toBeNull();
      playView.unmount();

      gameUI.isGoldenGoal = true;
      const ggView = render(InGameHUD);
      expect(ggView.container.querySelector('.glowing-ball-svg')).not.toBeNull();
      expect(ggView.container.innerHTML).toContain('#FEF9C3');
      expect(ggView.container.innerHTML).toContain('#FACC15');
      expect(ggView.container.innerHTML).toContain('#451A03');
      expect(ggView.container.querySelector('.golden-goal-floating-badge')).toBeNull();
      expect(ggView.container.textContent).not.toMatch(/GOL DE ORO/i);
      expect(ggView.container.querySelector('.is-warning-30s')).toBeNull();
      ggView.unmount();
    });

    it('Item 10: removes sys-bolt-svg from system chat notices', () => {
      gameUI.chatMessages = [
        { id: 's1', sender: 'Sistema', team: 'SYSTEM', text: 'Partido iniciado', isSystem: true }
      ];
      const { container } = render(InGameHUD);
      expect(container.querySelector('.chat-system-notice')).not.toBeNull();
      expect(container.querySelector('.sys-bolt-svg')).toBeNull();
    });

    it('Items 18 & 19 & 23: adds icon-only Ver Repeticiones left of Grabar and replaces post-stop banner without downloads', () => {
      const view = render(InGameHUD);
      const replayBtn = view.container.querySelector('#btn-hud-replays');
      const recBtn = view.container.querySelector('#btn-hud-record');
      expect(replayBtn).not.toBeNull();
      expect(recBtn).not.toBeNull();
      expect(
        replayBtn!.compareDocumentPosition(recBtn!) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(replayBtn).toHaveAttribute('aria-label', 'Ver Repeticiones');
      expect(replayBtn).toHaveAttribute('title', 'Ver Repeticiones guardadas');
      expect(replayBtn?.querySelector('.replay-btn-svg')).not.toBeNull();
      expect(view.container.querySelector('.replay-label')).toBeNull();
      view.unmount();

      matchRecorder.showPostRecordPrompt = true;
      (matchRecorder as any).hasRecordedClip = true;
      const postRecView = render(InGameHUD);
      expect((postRecView.container.textContent ?? '').replace(/\s+/g, ' ')).toContain(
        'Grabación guardada en tu cuenta. Ve al Visor de Repeticiones en el Lobby o HUD para verla o descargar el video.'
      );
      expect(postRecView.container.textContent).not.toContain('REPLAY (.LXR)');
      expect(postRecView.container.textContent).not.toContain('VIDEO (.');
      postRecView.unmount();
    });
  });

  describe('Item 3: PhysicsModal stamina regeneration defaults', () => {
    it('renders staminaRegenMovingRate control under mechanics tab cleanly', () => {
      gameUI.activeModifiersTab = 'mechanics';
      const { container } = render(PhysicsModal);
      expect(container.textContent).toContain('Velocidad de recarga en movimiento');
    });
  });

  describe('Items 12 & 13: TeamSelectModal Slide 0 Stats Redesign', () => {
    it('renders PTS | G | A | S | P | T columns, saves, hero summary, team expand-all toggle, and expands breakdown without Toques', async () => {
      gameUI.matchPhase = 0;
      gameUI.fsmPhase = 'STOPPED';
      gameUI.hasCompletedMatch = true;
      gameUI.activeSlide = 'STATS';
      gameUI.activeModal = 'STATS';

      const makePlayer = (overrides: Partial<PlayerStatEntry>): PlayerStatEntry => ({
        nickname: 'Player',
        points: 100,
        goals: 1,
        assists: 0,
        passes: 3,
        shots: 2,
        saves: 4,
        ...overrides
      });

      const red1 = makePlayer({
        nickname: 'Alpha',
        points: 240,
        goals: 2,
        assists: 1,
        saves: 3,
        passes: 5,
        shots: 4
      });
      const blue1 = makePlayer({
        nickname: 'Beta',
        points: 180,
        goals: 1,
        assists: 1,
        saves: 6,
        passes: 2,
        shots: 3,
        isMvp: true
      });
      gameUI.redTeamStats = [red1];
      gameUI.blueTeamStats = [blue1];
      gameUI.mvp = {
        nickname: blue1.nickname,
        points: blue1.points,
        goals: blue1.goals,
        assists: blue1.assists,
        team: 'blue'
      };
      gameUI.lastMatchStats = {
        redScore: 2,
        blueScore: 1,
        matchDuration: 185,
        winner: 'red',
        winnerTeamName: 'RED',
        redTeamName: 'RED',
        blueTeamName: 'BLUE',
        redAcronym: 'RED',
        blueAcronym: 'BLU',
        mvpPlayerId: null,
        mvpName: blue1.nickname,
        mvpScore: blue1.points,
        players: [red1, blue1]
      };

      const { container, getAllByText } = render(TeamSelectModal);
      expect(container.textContent).toContain('PTS');
      expect(container.textContent).toContain('G');
      expect(container.textContent).toContain('A');
      expect(container.textContent).toContain('S');
      expect(container.textContent).toContain('P');
      expect(container.textContent).toContain('T');
      expect(container.textContent).toContain('03:05');
      expect(container.textContent).toContain('Desplegar todos');
      expect(container.textContent).not.toContain('Toques');

      const expandBtns = getAllByText(/Desplegar todos/i);
      await fireEvent.click(expandBtns[0]!);
      expect(container.textContent).toContain('Gol (+100)');
      expect(container.textContent).toContain('Atajada (+100)');
      expect(container.textContent).not.toContain('Toques');
    });
  });

  describe('Items 15, 18, 27, 28: Lobby live ping, single logout nav & auth buttons', () => {
    it('shows "Midiendo..." when ping pending and live ms when > 0, and switches login/logout controls by auth state', () => {
      gameUI.rooms = [
        {
          id: 'R1',
          name: 'Sala Pending',
          playersCount: 2,
          maxPlayers: 6,
          ping: 0,
          roomType: 'casual',
          isPrivate: false,
          stadium: 'AF 3v3'
        },
        {
          id: 'R2',
          name: 'Sala Live',
          playersCount: 4,
          maxPlayers: 6,
          ping: 34,
          roomType: 'ranked',
          isPrivate: false,
          stadium: 'AF 3v3'
        }
      ];

      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.username = 'ProUser';
      const authLobby = render(Lobby);
      expect(authLobby.queryByTestId('topbar-login-btn')).toBeNull();
      expect(authLobby.container.textContent).not.toContain('CERRAR SESIÓN');
      expect(authLobby.container.textContent).toContain('Midiendo...');
      expect(authLobby.container.textContent).toContain('34 ms');
      expect(authLobby.container.querySelector('.ping-optimal')).not.toBeNull();
      authLobby.unmount();

      (gameUI as any).activeSettingsTab = 'account';
      const settingsAuth = render(SettingsModal);
      expect(settingsAuth.getByTestId('btn-settings-logout')).toBeInTheDocument();
      expect(settingsAuth.container.textContent).toContain('Cerrar sesión');
      settingsAuth.unmount();

      userProfile.isAuthenticated = false;
      userProfile.isGuest = true;
      const guestLobby = render(Lobby);
      expect(guestLobby.getByTestId('topbar-login-btn')).toBeInTheDocument();
      expect(guestLobby.container.textContent).toContain('Iniciar sesión');
      expect(guestLobby.container.textContent).not.toContain('Cerrar sesión');
      guestLobby.unmount();
    });
  });

  describe('Item 29: SettingsModal Account Tab & Avatar Tab separation', () => {
    it('renders Cuenta tab with authenticated summary + stats + 15-char rename and guest banner CTA, while keeping rename out of Avatar tab', () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.username = 'Campeon10';
      userProfile.email = 'campeon@legacyx.gg';
      userProfile.role = 'superadmin';
      userProfile.isVerified = true;
      userProfile.elo = 1420;
      userProfile.stats = {
        matchesPlayed: 22,
        wins: 14,
        losses: 6,
        draws: 2,
        goals: 31,
        assists: 18,
        saves: 27,
        mvpCount: 7
      };

      // Avatar tab must NOT keep username-change-card
      (gameUI as any).activeSettingsTab = 'avatar';
      const avatarView = render(SettingsModal);
      expect(avatarView.container.querySelector('.username-change-card')).toBeNull();
      avatarView.unmount();

      (gameUI as any).activeSettingsTab = 'account';
      const authView = render(SettingsModal);
      expect(authView.container.textContent).toContain('Campeon10');
      expect(authView.container.textContent).toContain('campeon@legacyx.gg');
      expect(authView.container.textContent).toContain('1420');
      expect(authView.container.textContent).toContain('31');
      expect(authView.container.textContent).toContain('27');
      expect(authView.container.querySelector('input[maxlength="15"]')).not.toBeNull();
      authView.unmount();

      userProfile.isAuthenticated = false;
      userProfile.isGuest = true;
      const guestView = render(SettingsModal);
      expect(guestView.container.textContent).toContain('Iniciar sesión / Crear cuenta');
      guestView.unmount();
    });
  });
});
