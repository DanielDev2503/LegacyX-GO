import { describe, it, expect, beforeEach, vi } from 'vitest';

const nativeMock = vi.hoisted(() => ({
  isNative: false,
  setCollectionEnabled: vi.fn(async () => {}),
  setScreenName: vi.fn(async () => {}),
  logEvent: vi.fn(async () => {}),
  setUserProperty: vi.fn(async () => {})
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => nativeMock.isNative
  }
}));

vi.mock('@capacitor-community/firebase-analytics', () => ({
  FirebaseAnalytics: {
    setCollectionEnabled: nativeMock.setCollectionEnabled,
    setScreenName: nativeMock.setScreenName,
    logEvent: nativeMock.logEvent,
    setUserProperty: nativeMock.setUserProperty
  }
}));

import {
  initAnalytics,
  initAnalyticsSync,
  trackEvent,
  trackPageView,
  setAnalyticsUserProperty,
  resolveRoomMode,
  resetAnalyticsForTests
} from '../../src/analytics/analytics.js';

describe('Unified analytics (GA4 Web + Firebase Analytics Android)', () => {
  beforeEach(() => {
    nativeMock.isNative = false;
    nativeMock.setCollectionEnabled.mockClear();
    nativeMock.setScreenName.mockClear();
    nativeMock.logEvent.mockClear();
    nativeMock.setUserProperty.mockClear();
    resetAnalyticsForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('never throws when gtag is blocked or missing measurement ID', () => {
    vi.stubGlobal('window', {
      location: { hostname: 'www.legacyxgo.com' },
      gtag: () => {
        throw new Error('Blocked by AdBlock');
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', { readyState: 'complete', title: 'LegacyX-GO' });

    expect(initAnalyticsSync('')).toBe(false);
    expect(() => trackPageView('/play', 'Play')).not.toThrow();
    expect(() => trackEvent('play_click', { source: 'hero' })).not.toThrow();
    expect(initAnalyticsSync('G-TEST000001')).toBe(false);
  });

  it('skips localhost on Web unless override or debug flag is used', () => {
    const dataLayer: unknown[] = [];
    vi.stubGlobal('window', {
      location: { hostname: 'localhost' },
      dataLayer,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      title: 'Local',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn() }
    });

    vi.stubEnv('VITE_GA4_MEASUREMENT_ID', 'G-LOCAL12345');
    vi.stubEnv('VITE_GA4_DEBUG', 'false');

    expect(initAnalyticsSync()).toBe(false);
    expect(dataLayer).toHaveLength(0);

    vi.unstubAllEnvs();
  });

  it('configures GA4 with send_page_view:false, sends page_view and discrete events, and defers gtag.js', () => {
    const dataLayer: unknown[] = [];
    const listeners = new Map<string, () => void>();
    const appended: Array<{ src: string; async: boolean }> = [];

    vi.stubGlobal('window', {
      location: { hostname: 'www.legacyxgo.com' },
      dataLayer,
      addEventListener: vi.fn((ev: string, fn: () => void) => listeners.set(ev, fn)),
      removeEventListener: vi.fn((ev: string) => listeners.delete(ev))
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      title: 'LegacyX-GO',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn((el: { src: string; async: boolean }) => appended.push(el)) }
    });

    expect(initAnalyticsSync('G-WEB1234567')).toBe(true);
    expect(appended).toHaveLength(0);

    trackPageView('/como-jugar', 'Cómo jugar');
    trackEvent('play_click', { source: 'landing_hero', platform: 'web' });
    trackEvent('signup_completed', { auth_mode: 'guest', platform: 'web' });
    trackEvent('create_room', { mode: '3v3', is_private: true, stadium: 'mediano' });
    trackEvent('join_room', { mode: '3v3', is_private: false, stadium: 'mediano' });
    trackEvent('match_started', { mode: '3v3', is_practice: false });
    trackEvent('match_end', {
      duration_seconds: 185,
      mode: '3v3',
      score_red: 3,
      score_blue: 1,
      platform: 'web'
    });
    trackEvent('ad_rewarded_completed', { reward_amount: 50, platform: 'web' });
    trackEvent('download_app_click', { source: 'lobby_banner' });
    setAnalyticsUserProperty('preferred_locale', 'es');

    const serialized = JSON.stringify(dataLayer);
    expect(serialized).toContain('"send_page_view":false');
    expect(serialized).toContain('"page_view"');
    expect(serialized).toContain('"page_path":"/como-jugar"');
    expect(serialized).toContain('"play_click"');
    expect(serialized).toContain('"signup_completed"');
    expect(serialized).toContain('"create_room"');
    expect(serialized).toContain('"join_room"');
    expect(serialized).toContain('"match_started"');
    expect(serialized).toContain('"match_end"');
    expect(serialized).toContain('"ad_rewarded_completed"');
    expect(serialized).toContain('"download_app_click"');
    expect(serialized).toContain('"preferred_locale":"es"');

    listeners.get('pointerdown')?.();
    expect(appended).toHaveLength(1);
    expect(appended[0]!.async).toBe(true);
    expect(appended[0]!.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-WEB1234567');
  });

  it('routes all events to Firebase Analytics on native Android and never calls window.gtag', async () => {
    nativeMock.isNative = true;
    const gtagSpy = vi.fn();
    const appendSpy = vi.fn();

    vi.stubGlobal('window', {
      location: { hostname: 'localhost' },
      gtag: gtagSpy,
      dataLayer: [],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      title: 'LegacyX-GO Android',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: appendSpy }
    });

    await initAnalytics('G-IGNORED');
    trackPageView('/play', 'Play Android');
    trackEvent('match_end', {
      duration_seconds: 120,
      mode: '1v1',
      score_red: 2,
      score_blue: 3,
      platform: 'android'
    });
    setAnalyticsUserProperty('platform_tier', 'mobile');

    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 15));

    expect(gtagSpy).not.toHaveBeenCalled();
    expect(appendSpy).not.toHaveBeenCalled();
    expect(nativeMock.setCollectionEnabled).toHaveBeenCalledWith({ enabled: true });
    expect(nativeMock.setScreenName).toHaveBeenCalledWith({
      screenName: '/play',
      nameOverride: 'Play Android'
    });
    expect(nativeMock.logEvent).toHaveBeenCalledWith({
      name: 'page_view',
      params: { page_path: '/play', page_title: 'Play Android' }
    });
    expect(nativeMock.logEvent).toHaveBeenCalledWith({
      name: 'match_end',
      params: {
        duration_seconds: 120,
        mode: '1v1',
        score_red: 2,
        score_blue: 3,
        platform: 'android'
      }
    });
    expect(nativeMock.setUserProperty).toHaveBeenCalledWith({
      name: 'platform_tier',
      value: 'mobile'
    });
  });

  it('maps maxPlayers to expected analytics room modes', () => {
    expect(resolveRoomMode(2)).toBe('1v1');
    expect(resolveRoomMode(6)).toBe('3v3');
    expect(resolveRoomMode(8)).toBe('4v4');
    expect(resolveRoomMode(12)).toBe('custom');
  });

  it('emits match_end strictly once per match transition in GameUIStore', async () => {
    const dataLayer: unknown[] = [];
    vi.stubGlobal('window', {
      location: { hostname: 'www.legacyxgo.com' },
      dataLayer,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      title: 'LegacyX-GO',
      activeElement: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn() }
    });

    initAnalyticsSync('G-STORE12345');
    const { gameUI } = await import('../../src/ui/state/gameUI.svelte.js');
    gameUI.hasJoinedInitialSync = true;
    gameUI.previousMatchPhase = 0;
    gameUI.matchPhase = 0;
    gameUI.redScore = 3;
    gameUI.blueScore = 2;

    gameUI.handleMatchPhaseTransition(3);
    gameUI.handleMatchPhaseTransition(5);
    gameUI.handleMatchPhaseTransition(5);
    gameUI.handleMatchPhaseTransition(5);

    const matchEndEvents = dataLayer.filter(
      (entry) => Array.isArray(entry) && entry[0] === 'event' && entry[1] === 'match_end'
    );
    expect(matchEndEvents).toHaveLength(1);
    const payload = (matchEndEvents[0] as unknown[])[2] as Record<string, unknown>;
    expect(payload.score_red).toBe(3);
    expect(payload.score_blue).toBe(2);

    // Starting a second match permits a second distinct match_end
    gameUI.handleMatchPhaseTransition(3);
    gameUI.handleMatchPhaseTransition(5);
    const matchEndEventsAfter = dataLayer.filter(
      (entry) => Array.isArray(entry) && entry[0] === 'event' && entry[1] === 'match_end'
    );
    expect(matchEndEventsAfter).toHaveLength(2);
  });
});
