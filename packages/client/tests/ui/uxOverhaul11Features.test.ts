import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { compile } from 'svelte/compiler';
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

  it('TeamSelectModal removes ping ms/controls box, adds +Bot/Vaciar flanking formation, and uses unified scroll', () => {
    const filePath = path.resolve(process.cwd(), 'src/ui/modals/TeamSelectModal.svelte');
    const source = readFileSync(filePath, 'utf8');

    expect(source).not.toContain('token-ping-line');
    expect(source).not.toContain('seat-ping');
    expect(source).not.toContain('team-controls-box');
    expect(source).toContain('formation-controls-row');
    expect(source).toContain('btn-add-bot-red');
    expect(source).toContain('btn-clear-red');
    expect(source).toContain('btn-add-bot-blue');
    expect(source).toContain('btn-clear-blue');
    expect(source).not.toContain('<div class="zone-players-stack custom-scrollbar');
    expect(source).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
  });

  it('SettingsModal mounts shared KitEditor with 3 channel tabs + 28-color closed palette (no type="color"/hex input in Kits) and compiles with 0 warnings', () => {
    const filePath = path.resolve(process.cwd(), 'src/ui/modals/SettingsModal.svelte');
    const source = readFileSync(filePath, 'utf8');
    const kitEditorSrc = readFileSync(
      path.resolve(process.cwd(), 'src/ui/components/KitEditor.svelte'),
      'utf8'
    );

    expect(source).not.toContain('id="kit-color-primary"');
    expect(source).not.toContain('hex-mini-input');
    expect(source).not.toContain('id="ball-hex-color"');
    expect(source).not.toContain('hex-text-input');
    expect(source).toContain('<KitEditor');
    expect(kitEditorSrc).toContain('kit-channel-tabs');
    expect(kitEditorSrc).toContain('KIT_COLOR_PALETTE');
    expect(source).toContain('KIT_PATTERN_CATALOG');

    const compiled = compile(source, { filename: filePath, generate: 'client' });
    expect(compiled.warnings).toHaveLength(0);
  }, 15000);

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

    // Touch visibility state machine
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);
    gameUI.touchControlsHiddenByGamepad = true;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(false);
    gameUI.isHudEditorOpen = true;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);
    gameUI.isHudEditorOpen = false;
    gameUI.touchControlsHiddenByGamepad = false;
    expect(gameUI.shouldRenderMobileTouchControls).toBe(true);

    const hudSource = readFileSync(
      path.resolve(process.cwd(), 'src/ui/hud/InGameHUD.svelte'),
      'utf8'
    );
    expect(hudSource).toContain('{#if gameUI.shouldRenderMobileTouchControls}');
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

    const lobbySource = readFileSync(
      path.resolve(process.cwd(), 'src/ui/screens/Lobby.svelte'),
      'utf8'
    );
    const rankingSource = readFileSync(
      path.resolve(process.cwd(), 'src/ui/components/LobbyRankingView.svelte'),
      'utf8'
    );
    expect(lobbySource).not.toContain('userProfile.prefetchAllLeaderboards');
    expect(lobbySource).not.toContain('userProfile.selectLeaderboardCategory');
    expect(rankingSource).toContain('onMount');
    expect(rankingSource).toContain(
      'userProfile.selectLeaderboardCategory(userProfile.leaderboardCategory)'
    );
    expect(rankingSource).toContain('rank-skeleton-row');
  });
});
