import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createStadium } from '@legacyx/core';
import { gameUI, DEFAULT_SETTINGS, sanitizeKitRecord } from '../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../src/ui/state/userProfile.svelte.js';
import { SoundFX } from '../src/audio/SoundFX.js';
import { GameRenderer } from '../src/renderer/GameRenderer.js';
import { OffscreenIndicatorRenderer } from '../src/renderer/OffscreenIndicatorRenderer.js';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    }
  };
}

describe('Cloud Kits, Club Kit Toggle, Music Auto-Mute, Boosted SFX, DPR Cap & Touch Controls Default', () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    const store = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: store,
      configurable: true,
      writable: true
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true
    });
    globalThis.fetch = originalFetch;
    gameUI.setClubKits(null);
    gameUI.setKitSource('personal');
    gameUI.setAuthStatusReader(() => false);
    vi.restoreAllMocks();
  });

  it('sanitizes kit records and toggles personal/club kits without overwriting personal settings', () => {
    const clean = sanitizeKitRecord(
      {
        name: '  Los Galácticos FC Super Largo Name Here  ',
        tag: 'glx99',
        primaryColor: '#FF0055',
        secondaryColor: 'invalid-color',
        tertiaryColor: '#112233',
        pattern: 'stripes_vertical',
        hasOutline: true
      },
      DEFAULT_SETTINGS.localKit
    );

    expect(clean.name.length).toBeLessThanOrEqual(25);
    expect(clean.tag).toBe('GLX9');
    expect(clean.primaryColor).toBe('#ff0055');
    expect(clean.secondaryColor).toBe(DEFAULT_SETTINGS.localKit.secondaryColor);
    expect(clean.tertiaryColor).toBe('#112233');
    expect(clean.outlineColor).toBe('#000000');

    gameUI.setAuthStatusReader(() => true);
    gameUI.settings.localKit = {
      name: 'Personal FC',
      tag: 'PFC',
      primaryColor: '#111111',
      secondaryColor: '#222222',
      tertiaryColor: '#ffffff',
      pattern: 'solid',
      hasOutline: false,
      outline: false,
      outlineColor: 'none'
    };
    gameUI.settings.visitorKit = {
      name: 'Personal FC',
      tag: 'PFC',
      primaryColor: '#333333',
      secondaryColor: '#444444',
      tertiaryColor: '#ffffff',
      pattern: 'solid',
      hasOutline: false,
      outline: false,
      outlineColor: 'none'
    };

    gameUI.setClubKits({
      name: 'Club Legacy',
      acronym: 'CLG',
      primary_color: '#ffaa00',
      secondary_color: '#000000',
      accent_color: '#00e5ff',
      kit_home: {
        pattern: 'hoops',
        primaryColor: '#ffaa00',
        secondaryColor: '#111111',
        tertiaryColor: '#ffffff',
        hasOutline: true
      },
      kit_away: {
        pattern: 'diagonal',
        primaryColor: '#00e5ff',
        secondaryColor: '#0f172a',
        tertiaryColor: '#ffffff',
        hasOutline: false
      }
    });

    expect(gameUI.setKitSource('club')).toBe(true);
    expect(gameUI.effectiveLocalKit.tag).toBe('CLG');
    expect(gameUI.effectiveLocalKit.pattern).toBe('hoops');
    expect(gameUI.effectiveVisitorKit.pattern).toBe('diagonal');
    // Personal settings remain untouched!
    expect(gameUI.settings.localKit.name).toBe('Personal FC');
    expect(gameUI.settings.localKit.tag).toBe('PFC');

    gameUI.setKitSource('personal');
    expect(gameUI.effectiveLocalKit.tag).toBe('PFC');
    expect(gameUI.effectiveLocalKit.primaryColor).toBe('#111111');
  });

  it('debounces user cloud kit saves and calls /api/profile/kits', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );
    globalThis.fetch = fetchMock as any;

    const fakePayload = Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString('base64url');
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.isVerified = true;
    userProfile.jwt = `hdr.${fakePayload}.sig`;

    userProfile.scheduleUserKitsCloudSave(
      DEFAULT_SETTINGS.localKit,
      DEFAULT_SETTINGS.visitorKit,
      250
    );
    userProfile.scheduleUserKitsCloudSave(
      { ...DEFAULT_SETTINGS.localKit, primaryColor: '#00ff88' },
      DEFAULT_SETTINGS.visitorKit,
      250
    );

    expect(userProfile.kitsCloudSyncStatus).toBe('saving');
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(260);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('/api/profile/kits');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.localKit.primaryColor).toBe('#00ff88');
    expect(userProfile.kitsCloudSyncStatus).toBe('saved');
  });

  it('defaults musicInMatch to false and migrates existing saved true once', () => {
    expect(DEFAULT_SETTINGS.musicInMatch).toBe(false);

    localStorage.setItem(
      'haxball_settings_v1',
      JSON.stringify({ ...DEFAULT_SETTINGS, musicInMatch: true })
    );
    gameUI.loadPersistedState();
    expect(gameUI.settings.musicInMatch).toBe(false);
    expect(localStorage.getItem('lxg_music_in_match_default_off_v1')).toBe('1');

    // Manual re-enable persists across subsequent reloads
    gameUI.saveSettings({ musicInMatch: true });
    gameUI.loadPersistedState();
    expect(gameUI.settings.musicInMatch).toBe(true);
  });

  it('boosts turbo and dash procedural SFX gain levels and cleans up turbo nodes', () => {
    const gainsRecorded: number[] = [];
    const disconnected: string[] = [];

    const makeParam = () => ({
      setValueAtTime: vi.fn((val: number) => {
        gainsRecorded.push(val);
      }),
      linearRampToValueAtTime: vi.fn((val: number) => {
        gainsRecorded.push(val);
      }),
      exponentialRampToValueAtTime: vi.fn()
    });

    const mockCtx: any = {
      currentTime: 0,
      sampleRate: 44100,
      state: 'running',
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      createGain: vi.fn(() => ({
        gain: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(() => disconnected.push('gain'))
      })),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn()
      })),
      createOscillator: vi.fn(() => ({
        type: 'sine',
        frequency: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(() => disconnected.push('osc')),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null
      })),
      createBiquadFilter: vi.fn(() => ({
        type: 'bandpass',
        frequency: makeParam(),
        Q: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(() => disconnected.push('filter'))
      })),
      createBufferSource: vi.fn(() => ({
        buffer: null,
        loop: false,
        connect: vi.fn(),
        disconnect: vi.fn(() => disconnected.push('noise')),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null
      })),
      createBuffer: vi.fn(() => ({
        getChannelData: () => new Float32Array(128)
      }))
    };

    const origWin = globalThis.window;
    function MockAudioContext() {
      return mockCtx;
    }
    Object.defineProperty(globalThis, 'window', {
      value: { ...(origWin || {}), AudioContext: MockAudioContext },
      configurable: true,
      writable: true
    });

    try {
      const fx = new SoundFX();
      gainsRecorded.length = 0;
      fx.playDashWhoosh();
      expect(Math.max(...gainsRecorded)).toBeGreaterThanOrEqual(0.5);

      gainsRecorded.length = 0;
      fx.setTurboActive(true, 'turbo_classic');
      expect(gainsRecorded).toContain(0.38);

      fx.setTurboActive(false);
      expect(disconnected).toContain('noise');
      expect(disconnected).toContain('osc');
      expect(disconnected).toContain('filter');
      expect(disconnected).toContain('gain');
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWin,
        configurable: true,
        writable: true
      });
    }
  });

  it('caps Canvas DPR by resolutionMode and mobile/desktop environment', () => {
    const origWin = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { ...(origWin || {}), devicePixelRatio: 3, innerWidth: 740, innerHeight: 360 },
      configurable: true,
      writable: true
    });

    const mockCtx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      drawImage: vi.fn()
    };
    const mockCanvas: any = {
      width: 740,
      height: 360,
      clientWidth: 740,
      clientHeight: 360,
      getContext: vi.fn(() => mockCtx),
      getBoundingClientRect: vi.fn(() => ({ left: 0, top: 0, width: 740, height: 360 }))
    };

    try {
      const renderer = new GameRenderer(mockCanvas, {
        stadium: createStadium('pequeno')
      });
      renderer.isMobileLayout = true;

      // Auto + mobile caps at 1.5x
      renderer.setResolutionMode('auto');
      renderer.handleResize();
      expect(mockCanvas.width).toBe(Math.round(740 * 1.5));

      // Performance caps at 1.0x
      renderer.setResolutionMode('performance');
      expect(mockCanvas.width).toBe(740);

      // Native preserves full raw 3.0x DPR
      renderer.setResolutionMode('native');
      expect(mockCanvas.width).toBe(740 * 3);

      // Auto + desktop caps at 2.0x
      renderer.isMobileLayout = false;
      renderer.setResolutionMode('auto');
      renderer.handleResize();
      expect(mockCanvas.width).toBe(740 * 2);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWin,
        configurable: true,
        writable: true
      });
    }
  });

  it('defaults activeControlsSubTab to touch on mobile/app and preserves manual choice', () => {
    gameUI.setViewportEnvironment(740, 360, true, true, true, true);
    gameUI.resetControlsSubTabAutoForTests();
    expect(gameUI.activeControlsSubTab).toBe('touch');

    gameUI.setControlsSubTab('keyboard', true);
    gameUI.openModal('SETTINGS');
    expect(gameUI.activeControlsSubTab).toBe('keyboard');
  });

  it('does not draw position indicators for visible discs inside non-occluding touch/chat zones, while still diverting truly offscreen arrows', () => {
    const translates: Array<[number, number]> = [];
    const ctx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn((x: number, y: number) => translates.push([x, y])),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1
    };

    const nonOccludingTouch = { x: 420, y: 120, width: 120, height: 120, occludesDisc: false };
    const renderer = new OffscreenIndicatorRenderer();

    // Visible disc right inside non-occluding mobile touch/chat zone -> 0 arrows
    renderer.draw(
      ctx,
      [{ id: 2, team: 2, x: 180, y: 0, radius: 15 } as any],
      1,
      0,
      0,
      300,
      180,
      600,
      360,
      0,
      { zoom: 1, chatWidth: 0, exclusionZones: [nonOccludingTouch] }
    );
    expect(translates).toHaveLength(0);

    // Offscreen disc behind the right edge -> 1 arrow pushed outside the non-occluding zone
    renderer.draw(
      ctx,
      [{ id: 2, team: 2, x: 900, y: 0, radius: 15 } as any],
      1,
      0,
      0,
      300,
      180,
      600,
      360,
      0,
      { zoom: 1, chatWidth: 0, exclusionZones: [nonOccludingTouch] }
    );
    expect(translates).toHaveLength(1);
    const [ax, ay] = translates[0]!;
    const insidePad =
      ax > nonOccludingTouch.x - 12 &&
      ax < nonOccludingTouch.x + nonOccludingTouch.width + 12 &&
      ay > nonOccludingTouch.y - 12 &&
      ay < nonOccludingTouch.y + nonOccludingTouch.height + 12;
    expect(insidePad).toBe(false);
  });

  it('InGameHUD mobile chat overrides desktop max-width and prevents input from pushing ENVIAR out of bounds', () => {
    const hudSrc = readFileSync(
      resolve(import.meta.dirname, '../src/ui/hud/InGameHUD.svelte'),
      'utf8'
    );
    const expandedMatch = hudSrc.match(/\.hud-chat-container\.mobile-chat-expanded\s*\{[\s\S]*?\}/);
    expect(expandedMatch?.[0] ?? '').toContain('max-width:');
    expect(expandedMatch?.[0] ?? '').toContain('overflow: hidden;');

    const inputMatch = hudSrc.match(/\.chat-text-input\s*\{[\s\S]*?\}/);
    expect(inputMatch?.[0] ?? '').toContain('min-width: 0;');
    expect(inputMatch?.[0] ?? '').toContain('width: 0;');

    const sendMatch = hudSrc.match(/\.chat-send-trigger\s*\{[\s\S]*?\}/);
    expect(sendMatch?.[0] ?? '').toContain('flex-shrink: 0;');
  });
});
