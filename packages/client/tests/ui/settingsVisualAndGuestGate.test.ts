// @vitest-environment happy-dom
import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  gameUI,
  normalizeBallSettings,
  type BallSkinType,
  type ScoreboardDesignType
} from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    }
  };
}

describe('Task: Visual Settings, Auto-Extrapolation, HUD Hooks & Guest Gating', () => {
  let memoryStorage: ReturnType<typeof makeMemoryStorage>;

  beforeEach(() => {
    memoryStorage = makeMemoryStorage();
    vi.stubGlobal('localStorage', memoryStorage);
    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.username = '';
    gameUI.onHudStateChange = undefined;
    gameUI.resetRoomSession();
    gameUI.saveSettings({
      ...DEFAULT_SETTINGS,
      localKit: { ...DEFAULT_SETTINGS.localKit },
      visitorKit: { ...DEFAULT_SETTINGS.visitorKit },
      emoteTriggers: [...DEFAULT_SETTINGS.emoteTriggers]
    });
  });

  afterEach(() => {
    gameUI.onHudStateChange = undefined;
    vi.unstubAllGlobals();
  });

  describe('1. BallSkinType, ScoreboardDesignType & Persistence', () => {
    it('supports all 11 ball texture skins including World Cup 2006-2026 and still normalizes solid -> color', () => {
      const textures: BallSkinType[] = [
        'classic',
        'retro',
        'neon',
        'cyber',
        'gold',
        'wc2006',
        'wc2010',
        'wc2014',
        'wc2018',
        'wc2022',
        'wc2026'
      ];

      for (const skin of textures) {
        const normalized = normalizeBallSettings({
          ballMode: 'texture',
          ballSkin: skin,
          ballCustomColor: '#ff0055'
        });
        expect(normalized.ballMode).toBe('texture');
        expect(normalized.ballSkin).toBe(skin);
        expect(normalized.ballCustomColor).toBe('#ff0055');
      }

      const solidNormalized = normalizeBallSettings({
        ballMode: 'texture',
        ballSkin: 'solid',
        ballCustomColor: '#00ff88'
      });
      expect(solidNormalized.ballMode).toBe('color');
      expect(solidNormalized.ballSkin).toBe('classic');
      expect(solidNormalized.ballCustomColor).toBe('#00ff88');
    });

    it('defaults scoreboardDesign to original and persists World Cup scoreboard designs in localStorage', () => {
      expect(DEFAULT_SETTINGS.scoreboardDesign).toBe('original');
      expect(gameUI.settings.scoreboardDesign).toBe('original');

      const designs: ScoreboardDesignType[] = [
        'original',
        'wc2006',
        'wc2010',
        'wc2014',
        'wc2018',
        'wc2022',
        'wc2026'
      ];

      for (const design of designs) {
        gameUI.saveSettings({ scoreboardDesign: design });
        const persisted = JSON.parse(memoryStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
        expect(persisted.scoreboardDesign).toBe(design);
      }

      gameUI.settings.scoreboardDesign = 'original';
      gameUI.loadPersistedState();
      expect(gameUI.settings.scoreboardDesign).toBe('wc2026');
    });
  });

  describe('2. Auto-Extrapolation Scaling', () => {
    it('defaults autoExtrapolation to true and scales effectiveExtrapolationMs smoothly from pingMs (0ms <= 20ms, up to 85ms)', () => {
      expect(DEFAULT_SETTINGS.autoExtrapolation).toBe(true);
      expect(gameUI.settings.autoExtrapolation).toBe(true);

      gameUI.pingMs = 0;
      expect(gameUI.effectiveExtrapolationMs).toBe(0);

      gameUI.pingMs = 20;
      expect(gameUI.effectiveExtrapolationMs).toBe(0);

      gameUI.pingMs = 60;
      const midLow = gameUI.effectiveExtrapolationMs;
      expect(midLow).toBeGreaterThan(0);
      expect(midLow).toBeLessThan(85);

      gameUI.pingMs = 120;
      const midHigh = gameUI.effectiveExtrapolationMs;
      expect(midHigh).toBeGreaterThan(midLow);
      expect(midHigh).toBeLessThanOrEqual(85);

      gameUI.pingMs = 240;
      expect(gameUI.effectiveExtrapolationMs).toBe(85);

      gameUI.pingMs = 400;
      expect(gameUI.effectiveExtrapolationMs).toBe(85);
    });

    it('uses manual settings.extrapolationMs when autoExtrapolation is false', () => {
      gameUI.pingMs = 180;
      gameUI.saveSettings({ autoExtrapolation: false });
      gameUI.setExtrapolationMs(140);
      expect(gameUI.effectiveExtrapolationMs).toBe(140);

      gameUI.setExtrapolationMs(35);
      expect(gameUI.effectiveExtrapolationMs).toBe(35);
    });
  });

  describe('3. Goal Replay Phase 3.5 & Active Scorer Tracking', () => {
    it('tracks activeGoalScorerId and derives isGoalReplay from matchPhase === 3.5', () => {
      expect(gameUI.activeGoalScorerId).toBeNull();
      expect(gameUI.isGoalReplay).toBe(false);

      gameUI.activeGoalScorerId = 7;
      gameUI.matchPhase = 3.5;
      expect(gameUI.fsmPhase).toBe('GOAL_REPLAY');
      expect(gameUI.matchPhase).toBe(3.5);
      expect(gameUI.isGoalReplay).toBe(true);
      expect(gameUI.isMatchActive).toBe(true);

      gameUI.matchPhase = 1;
      expect(gameUI.isGoalReplay).toBe(false);

      gameUI.resetRoomSession();
      expect(gameUI.activeGoalScorerId).toBeNull();
    });
  });

  describe('4. HUD Timeline Observer Hooks', () => {
    it('emits onHudStateChange for telemetry, score_event, chat, banner, ui_overlay, and kits_updated', () => {
      const events: Array<{ kind: string; detail: any }> = [];
      gameUI.onHudStateChange = (kind, detail) => {
        events.push({ kind, detail });
      };

      gameUI.recordTelemetrySample(42, 60);
      gameUI.pushScoreEvent({
        playerName: 'Striker',
        eventType: 'GOL',
        pointsText: '+100 PTS',
        color: '#22c55e',
        team: 'red'
      });
      gameUI.addChatMessage({
        id: 'chat-1',
        team: 'RED',
        sender: 'Striker',
        text: 'Vamos!'
      });
      gameUI.applyMatchBanner({
        kind: 'GOAL',
        scoringTeam: 'red',
        scorerName: 'Striker',
        speedKmh: 112
      });
      gameUI.openModal('TEAM_MANAGEMENT');
      gameUI.activeSlide = 'STATS';
      gameUI.closeOverlay();
      gameUI.setRedKitVariant('away');

      const kinds = events.map((e) => e.kind);
      expect(kinds).toContain('telemetry');
      expect(kinds).toContain('score_event');
      expect(kinds).toContain('chat');
      expect(kinds).toContain('banner');
      expect(kinds).toContain('ui_overlay');
      expect(kinds).toContain('kits_updated');

      const telemetryEvt = events.find((e) => e.kind === 'telemetry');
      expect(telemetryEvt?.detail).toMatchObject({ pingMs: 42, fps: 60 });
    });
  });

  describe('5. Guest Fallback Enforcement (!userProfile.isAuthenticated)', () => {
    it('returns clean defaults for guests without erasing saved account settings, and restores them on login', () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      gameUI.saveSettings({
        ballMode: 'texture',
        ballSkin: 'wc2022',
        ballCustomColor: '#123456',
        scoreboardDesign: 'wc2018',
        localKit: {
          name: 'CUSTOM RED',
          tag: 'CRD',
          primaryColor: '#ff00aa',
          secondaryColor: '#111111',
          tertiaryColor: '#ffee00',
          outlineColor: '#000000',
          hasOutline: true,
          outline: true,
          pattern: 'vertical'
        },
        visitorKit: {
          name: 'CUSTOM BLUE',
          tag: 'CBL',
          primaryColor: '#00aa55',
          secondaryColor: '#222222',
          tertiaryColor: '#ffffff',
          outlineColor: '#000000',
          hasOutline: true,
          outline: true,
          pattern: 'checkerboard'
        }
      });

      expect(gameUI.effectiveBallMode).toBe('texture');
      expect(gameUI.effectiveBallSkin).toBe('wc2022');
      expect(gameUI.effectiveBallCustomColor).toBe('#123456');
      expect(gameUI.effectiveScoreboardDesign).toBe('wc2018');
      expect(gameUI.effectiveLocalKit.primaryColor).toBe('#ff00aa');
      expect(gameUI.effectiveVisitorKit.primaryColor).toBe('#00aa55');

      // Switch to Guest (unauthenticated)
      userProfile.isAuthenticated = false;
      userProfile.isGuest = true;
      gameUI.setPlayerNickname('inv_Visitante');
      gameUI.rosterPlayers = [
        {
          id: 1,
          peerId: 'host',
          nickname: 'inv_Visitante',
          name: 'inv_Visitante',
          avatar: '1',
          team: 'red',
          isAdmin: true,
          isHost: true,
          ping: 0,
          localKit: { ...gameUI.settings.localKit },
          visitorKit: { ...gameUI.settings.visitorKit }
        },
        {
          id: 2,
          peerId: 'p2',
          nickname: 'inv_Rival',
          name: 'inv_Rival',
          avatar: '2',
          team: 'blue',
          isAdmin: false,
          isHost: false,
          ping: 25,
          localKit: { ...gameUI.settings.localKit },
          visitorKit: { ...gameUI.settings.visitorKit }
        }
      ];

      expect(gameUI.effectiveBallMode).toBe('texture');
      expect(gameUI.effectiveBallSkin).toBe('classic');
      expect(gameUI.effectiveBallCustomColor).toBe('#ffffff');
      expect(gameUI.effectiveScoreboardDesign).toBe('original');
      expect(gameUI.effectiveLocalKit.primaryColor).toBe('#e74c3c');
      expect(gameUI.effectiveLocalKit.pattern).toBe('solid');
      expect(gameUI.effectiveVisitorKit.primaryColor).toBe('#3498db');
      expect(gameUI.effectiveVisitorKit.pattern).toBe('solid');
      expect(gameUI.redCaptainKit.primaryColor).toBe('#e74c3c');
      expect(gameUI.redCaptainKit.pattern).toBe('solid');
      expect(gameUI.blueCaptainKit.primaryColor).toBe('#3498db');
      expect(gameUI.blueCaptainKit.pattern).toBe('solid');

      // Saved settings MUST remain intact for when user signs back in
      expect(gameUI.settings.ballSkin).toBe('wc2022');
      expect(gameUI.settings.scoreboardDesign).toBe('wc2018');
      expect(gameUI.settings.localKit.primaryColor).toBe('#ff00aa');

      // Log back in -> custom settings immediately return
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      expect(gameUI.effectiveBallSkin).toBe('wc2022');
      expect(gameUI.effectiveScoreboardDesign).toBe('wc2018');
      expect(gameUI.effectiveLocalKit.primaryColor).toBe('#ff00aa');
    });
  });

  describe('6. SettingsModal.svelte: Visual Tab, Auto-Extrapolation & Guest Gates (Rendered DOM)', () => {
    it('renders Video tab with auto-extrapolation and without ball customization, and Visual tab with all 11 ball skins, Color sólido, and 7 MatchScoreboard previews when authenticated', async () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.username = 'TesterPro';
      gameUI.activeSettingsTab = 'video';

      const { getByRole, getByText, queryByText, container } = render(SettingsModal);

      // Video tab has auto-extrapolation and no ball customization
      expect(getByText(/Extrapolación automática/i)).toBeInTheDocument();
      expect(queryByText(/Personalización del Balón/i)).not.toBeInTheDocument();

      // Click Personalización visual tab
      const visualTab = getByRole('button', { name: /Personalización visual/i });
      await fireEvent.click(visualTab);

      expect(getByText(/Personalización del Balón/i)).toBeInTheDocument();
      expect(getByText(/Color sólido/i)).toBeInTheDocument();
      expect(getByText(/Personalización del Marcador/i)).toBeInTheDocument();

      // 7 MatchScoreboard previews rendered (original + wc2006..wc2026)
      const expectedDesigns: ScoreboardDesignType[] = [
        'original',
        'wc2006',
        'wc2010',
        'wc2014',
        'wc2018',
        'wc2022',
        'wc2026'
      ];
      for (const design of expectedDesigns) {
        expect(container.querySelector(`[data-design="${design}"]`)).not.toBeNull();
      }

      // All 11 classic + World Cup ball skin labels appear in the ball grid
      for (const label of [
        'Clásico',
        'Retro',
        'Neón',
        'Cyber',
        'Oro',
        '2006',
        '2010',
        '2014',
        '2018',
        '2022',
        '2026'
      ]) {
        expect(container.textContent).toContain(label);
      }
    });

    it('gates visual, kits, avatar, and account tabs for guests with lock badges and account-only cards, while keeping controls/audio/video open', async () => {
      userProfile.isAuthenticated = false;
      userProfile.isGuest = true;
      gameUI.activeSettingsTab = 'controls';

      const { getByRole, getByText, queryByText } = render(SettingsModal);
      const nav = getByRole('navigation');

      const restrictedPatterns = [
        /^Personalización visual/i,
        /^Equipaciones/i,
        /^Avatar y emotes/i,
        /^Cuenta/i
      ];
      for (const pattern of restrictedPatterns) {
        const tabBtn = within(nav).getByRole('button', { name: pattern });
        expect(tabBtn.classList.contains('locked')).toBe(true);
        await fireEvent.click(tabBtn);
        expect(getByText('Exclusivo para cuentas registradas')).toBeInTheDocument();
        expect(
          getByRole('button', { name: /Iniciar sesión \/ Crear cuenta/i })
        ).toBeInTheDocument();
      }

      const openPatterns = [/^Controles/i, /^Sonido/i, /^Video y gráficos/i];
      for (const pattern of openPatterns) {
        const tabBtn = within(nav).getByRole('button', { name: pattern });
        expect(tabBtn.classList.contains('locked')).toBe(false);
        await fireEvent.click(tabBtn);
        expect(queryByText('Exclusivo para cuentas registradas')).not.toBeInTheDocument();
      }
    });

    it('renders KitEditor with KitPatternBadge in the Kits tab when authenticated', async () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.username = 'KitTester';
      gameUI.activeSettingsTab = 'controls';

      const { getByRole, container } = render(SettingsModal);
      const kitsTab = getByRole('button', { name: /Equipaciones/i });
      await fireEvent.click(kitsTab);

      expect(container.querySelector('.kit-pattern-badge')).not.toBeNull();
      expect(container.querySelector('.scoreboard-preview-badge')).toBeNull();
    });
  });
});
