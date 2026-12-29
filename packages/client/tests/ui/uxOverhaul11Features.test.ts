// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  KIT_COLOR_PALETTE,
  KIT_PATTERN_CATALOG,
  KIT_PATTERNS,
  getKitPatternCss,
  drawKitPatternShapes
} from '../../src/ui/utils/kitPatterns';
import { findActiveGamepad, pollGamepadInput } from '../../src/controllers/InputManager';
import { DEFAULT_GAMEPAD_BINDS, gameUI } from '../../src/ui/state/gameUI.svelte';
import { userProfile } from '../../src/ui/state/userProfile.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import LobbyRankingView from '../../src/ui/components/LobbyRankingView.svelte';

describe('UX Overhaul Verification Suite (TeamSelect, Kits, Gamepad, Rankings, Mobile)', () => {
  const originalFetch = globalThis.fetch;
  const originalGetGamepads = typeof navigator !== 'undefined' ? navigator.getGamepads : undefined;

  beforeEach(() => {
    gameUI.setViewportEnvironment(390, 844, true, false, true, true);
    gameUI.settings.mobileControlsEnabled = 'on';
    gameUI.isHudEditorOpen = false;
    gameUI.activeModal = 'NONE';
    gameUI.touchControlsHiddenByGamepad = false;
    gameUI.touchRestoreOverride = false;
    gameUI.isGamepadActive = false;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (typeof navigator !== 'undefined') {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: originalGetGamepads
      });
    }
    vi.restoreAllMocks();
  });

  it('expands kit catalog to 16 distinct patterns and a curated 28-color palette', () => {
    expect(KIT_PATTERNS).toHaveLength(16);
    expect(KIT_PATTERN_CATALOG).toHaveLength(16);
    expect(KIT_COLOR_PALETTE).toHaveLength(28);
    expect(new Set(KIT_COLOR_PALETTE.map((c) => c.hex.toLowerCase())).size).toBe(28);

    const cssSet = new Set(
      KIT_PATTERNS.map((pattern) =>
        getKitPatternCss({
          primaryColor: '#e74c3c',
          secondaryColor: '#ffffff',
          pattern
        })
      )
    );
    expect(cssSet.size).toBe(16);

    const fillRect = vi.fn();
    const fill = vi.fn();
    const ctx: any = {
      fillStyle: '',
      fillRect,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill
    };
    drawKitPatternShapes(ctx, 0, 0, 40, 40, 'chevrons', '#ffffff');
    drawKitPatternShapes(ctx, 0, 0, 40, 40, 'pinstripes', '#ffffff');
    expect(fill).toHaveBeenCalled();
    expect(fillRect).toHaveBeenCalled();
  });

  it('TeamSelectModal removes ping ms/controls box and renders +Bot/Vaciar flanking formation controls', () => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.matchPhase = 0;
    gameUI.activeSlide = 'MENU';
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);

    const { container, getByTestId } = render(TeamSelectModal);
    expect(container.querySelector('.token-ping-line')).toBeNull();
    expect(container.querySelector('.seat-ping')).toBeNull();
    expect(container.querySelector('.team-controls-box')).toBeNull();
    expect(container.querySelector('.formation-controls-row')).not.toBeNull();
    expect(getByTestId('btn-add-bot-red')).toBeInTheDocument();
    expect(getByTestId('btn-clear-red')).toBeInTheDocument();
    expect(getByTestId('btn-add-bot-blue')).toBeInTheDocument();
    expect(getByTestId('btn-clear-blue')).toBeInTheDocument();
  });

  it('SettingsModal mounts shared KitEditor with 3 channel tabs + closed palette (no type="color" or hex input in Kits)', () => {
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.username = 'KitTester';
    gameUI.activeSettingsTab = 'kits';

    const { container } = render(SettingsModal);
    expect(container.querySelector('#kit-color-primary')).toBeNull();
    expect(container.querySelector('.hex-mini-input')).toBeNull();
    expect(container.querySelector('#ball-hex-color')).toBeNull();
    expect(container.querySelector('.hex-text-input')).toBeNull();
    expect(container.querySelector('.kit-channel-tabs')).not.toBeNull();
    expect(container.querySelectorAll('input[type="color"]').length).toBe(0);
  });

  it('Gamepad detection ignores 0-button phantom devices, tracks activity, and toggles touch overlay visibility', () => {
    const phantom = {
      connected: true,
      id: 'HID Sensor',
      mapping: '',
      buttons: [],
      axes: []
    } as unknown as Gamepad;
    const realPad = {
      connected: true,
      id: 'DualSense Wireless Controller',
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
    } as unknown as Gamepad;

    expect(findActiveGamepad([phantom])).toBeNull();
    expect(findActiveGamepad([phantom, realPad])).toBe(realPad);

    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [phantom, realPad]
    });
    const idlePoll = pollGamepadInput(DEFAULT_GAMEPAD_BINDS, 0.18, new Set());
    expect(idlePoll.connected).toBe(true);
    expect(idlePoll.hasActivity).toBe(false);

    (realPad.buttons[0] as any).pressed = true;
    const activePoll = pollGamepadInput(DEFAULT_GAMEPAD_BINDS, 0.18, new Set());
    expect(activePoll.hasActivity).toBe(true);

    // Touch visibility state machine + rendered InGameHUD check
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);
    const hudVisible = render(InGameHUD);
    expect(hudVisible.container.querySelector('.mobile-controls-overlay')).not.toBeNull();
    hudVisible.unmount();

    gameUI.touchControlsHiddenByGamepad = true;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(false);
    const hudHidden = render(InGameHUD);
    expect(hudHidden.container.querySelector('.mobile-controls-overlay')).toBeNull();
    hudHidden.unmount();

    gameUI.isHudEditorOpen = true;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);
    gameUI.isHudEditorOpen = false;
    gameUI.touchControlsHiddenByGamepad = false;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);
  });

  it('Global Ranking caches all 4 categories in parallel and switches instantaneously without stale metric bleed', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/leaderboard')) {
        return new Response(JSON.stringify({ ok: false }), { status: 404 });
      }
      if (url.includes('get_leaderboard')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const cat = body.category as 'elo' | 'goals' | 'assists' | 'saves';
        const valueByCat = { elo: 1450, goals: 42, assists: 19, saves: 77 }[cat];
        return new Response(
          JSON.stringify([
            {
              position: 1,
              player_id: `p_${cat}`,
              username: `Star_${cat}`,
              metric_value: valueByCat,
              elo: 1450
            }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await userProfile.prefetchAllLeaderboards(true);
    expect(userProfile.leaderboardLoadedByCategory.elo).toBe(true);
    expect(userProfile.leaderboardLoadedByCategory.goals).toBe(true);
    expect(userProfile.leaderboardLoadedByCategory.assists).toBe(true);
    expect(userProfile.leaderboardLoadedByCategory.saves).toBe(true);

    userProfile.selectLeaderboardCategory('goals');
    expect(userProfile.leaderboardCategory).toBe('goals');
    expect(userProfile.isLeaderboardLoading).toBe(false);
    expect(userProfile.leaderboard[0]?.metricValue).toBe(42);

    userProfile.selectLeaderboardCategory('saves');
    expect(userProfile.leaderboardCategory).toBe('saves');
    expect(userProfile.leaderboard[0]?.metricValue).toBe(77);

    const rankingView = render(LobbyRankingView);
    expect(rankingView.container.textContent).toContain('Star_saves');
    rankingView.unmount();
  });
});
