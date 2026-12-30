// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  gameUI
} from '../../src/ui/state/gameUI.svelte.js';
import { musicPlayer } from '../../src/audio/MusicPlayer.svelte.js';
import { AdManager } from '../../src/ads/AdManager.svelte.js';
import IntroVideoOverlay from '../../src/ui/components/IntroVideoOverlay.svelte';
import SettingsAudioTab from '../../src/ui/modals/settings/SettingsAudioTab.svelte';

function resetMusicPlayerInternals(): void {
  const mp = musicPlayer as unknown as {
    audio: HTMLAudioElement | null;
    fetchedOnce: boolean;
    hasPickedInitialTrack: boolean;
    tracks: unknown[];
    lobbyTracks: unknown[];
    matchTracks: unknown[];
    isPlaying: boolean;
    currentContext: 'lobby' | 'match';
    lastMatchActive: boolean;
  };
  mp.audio = null;
  mp.fetchedOnce = false;
  mp.hasPickedInitialTrack = false;
  mp.tracks = [];
  mp.lobbyTracks = [];
  mp.matchTracks = [];
  mp.isPlaying = false;
  mp.currentContext = 'lobby';
  mp.lastMatchActive = false;
}

class MockAudioElement {
  public src = '';
  public preload = '';
  public loop = false;
  public volume = 1;
  public paused = true;
  public playCalls = 0;
  public pauseCalls = 0;
  private listeners = new Map<string, Array<() => void>>();

  public addEventListener(event: string, cb: () => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(cb);
    this.listeners.set(event, list);
  }

  public async play(): Promise<void> {
    this.playCalls += 1;
    this.paused = false;
    for (const cb of this.listeners.get('play') ?? []) cb();
  }

  public pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
    for (const cb of this.listeners.get('pause') ?? []) cb();
  }
}

describe('Opt-in lobby music defaults and lazy IntroVideoOverlay teardown', () => {
  const originalMusicEnabled = gameUI.settings.musicEnabled;
  const originalMusicInMatch = gameUI.settings.musicInMatch;
  const originalIsMuted = gameUI.settings.isMuted;

  beforeEach(() => {
    localStorage.clear();
    gameUI.settings.musicEnabled = DEFAULT_SETTINGS.musicEnabled;
    gameUI.settings.musicInMatch = DEFAULT_SETTINGS.musicInMatch;
    gameUI.settings.isMuted = false;
    resetMusicPlayerInternals();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    gameUI.settings.musicEnabled = originalMusicEnabled;
    gameUI.settings.musicInMatch = originalMusicInMatch;
    gameUI.settings.isMuted = originalIsMuted;
    resetMusicPlayerInternals();
  });

  it('defaults musicEnabled to false while preserving returning users who opted in via localStorage', () => {
    expect(DEFAULT_SETTINGS.musicEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.musicInMatch).toBe(false);

    // Returning user with saved musicEnabled: true
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ musicEnabled: true }));
    gameUI.loadPersistedState();
    expect(gameUI.settings.musicEnabled).toBe(true);

    // Returning user with saved musicEnabled: false
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ musicEnabled: false }));
    gameUI.loadPersistedState();
    expect(gameUI.settings.musicEnabled).toBe(false);

    // Legacy user without musicEnabled key falls back to opt-in default (false)
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ musicVolume: 0.8 }));
    gameUI.loadPersistedState();
    expect(gameUI.settings.musicEnabled).toBe(false);
  });

  it('makes zero /api/media/list requests during tryAutoStart and setPlaybackContext when musicEnabled is false', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    expect(gameUI.settings.musicEnabled).toBe(false);
    await musicPlayer.tryAutoStart();
    await musicPlayer.setPlaybackContext('lobby');
    await musicPlayer.setPlaybackContext('match');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(musicPlayer.isPlaying).toBe(false);
  });

  it('fetches /api/media/list and plays a lobby track when toggled on via LobbyTopBar or SettingsAudioTab', async () => {
    const createdAudio: MockAudioElement[] = [];
    vi.stubGlobal(
      'Audio',
      class extends MockAudioElement {
        constructor() {
          super();
          createdAudio.push(this);
        }
      }
    );
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        music: [
          { name: 'Chrome Echo.mp3', title: 'Chrome Echo', url: '/media/musica/Chrome%20Echo.mp3' }
        ],
        lobbyMusic: [
          { name: 'Chrome Echo.mp3', title: 'Chrome Echo', url: '/media/musica/Chrome%20Echo.mp3' }
        ],
        matchMusic: []
      })
    }));
    vi.stubGlobal('fetch', fetchSpy);

    // 1. Toggle on via LobbyTopBar handler (musicPlayer.toggleMusicEnabled(false))
    const enabled = musicPlayer.toggleMusicEnabled(false);
    expect(enabled).toBe(true);
    expect(gameUI.settings.musicEnabled).toBe(true);
    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/media/list');
      expect(createdAudio[0]?.playCalls).toBeGreaterThanOrEqual(1);
      expect(createdAudio[0]?.src).toContain('/media/musica/Chrome%20Echo.mp3');
    });

    // 2. Reset and toggle on via SettingsAudioTab checkbox
    gameUI.settings.musicEnabled = false;
    resetMusicPlayerInternals();
    createdAudio.length = 0;
    fetchSpy.mockClear();

    const { container } = render(SettingsAudioTab);
    const checkboxes = container.querySelectorAll<HTMLInputElement>(
      '.music-inline-check input[type="checkbox"]'
    );
    expect(checkboxes.length).toBeGreaterThanOrEqual(1);
    const musicEnabledCheckbox = checkboxes[0]!;
    expect(musicEnabledCheckbox.checked).toBe(false);

    musicEnabledCheckbox.checked = true;
    await fireEvent.change(musicEnabledCheckbox);

    expect(gameUI.settings.musicEnabled).toBe(true);
    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/media/list');
      expect(createdAudio[0]?.playCalls).toBeGreaterThanOrEqual(1);
    });
  });

  it('preserves AdManager audio suspend and restore when a player manually enabled music', async () => {
    const createdAudio: MockAudioElement[] = [];
    vi.stubGlobal(
      'Audio',
      class extends MockAudioElement {
        constructor() {
          super();
          createdAudio.push(this);
        }
      }
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          music: [
            {
              name: 'Solar Drift.mp3',
              title: 'Solar Drift',
              url: '/media/musica/Solar%20Drift.mp3'
            }
          ],
          lobbyMusic: [
            {
              name: 'Solar Drift.mp3',
              title: 'Solar Drift',
              url: '/media/musica/Solar%20Drift.mp3'
            }
          ],
          matchMusic: []
        })
      }))
    );

    musicPlayer.toggleMusicEnabled(false);
    await vi.waitFor(() => expect(musicPlayer.isPlaying).toBe(true));

    const manager = new AdManager({ isNative: () => false });
    manager.muteGameAudioForAd();
    expect(musicPlayer.isPlaying).toBe(false);
    expect(createdAudio[0]?.pauseCalls).toBeGreaterThanOrEqual(1);

    manager.restoreGameAudioAfterAd();
    await vi.waitFor(() => expect(musicPlayer.isPlaying).toBe(true));
    manager.stopCooldownTicker();
  });

  it('uses preload="metadata" on IntroVideoOverlay and aborts download (pause, remove src, load) on skip', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({ intros: [] })
        }))
      );

      const onFinish = vi.fn();
      const { container } = render(IntroVideoOverlay, {
        props: { onFinish }
      });

      const video = container.querySelector('video') as HTMLVideoElement | null;
      expect(video).not.toBeNull();
      expect(video!.getAttribute('preload')).toBe('metadata');
      expect(video!.getAttribute('src')).toContain(
        'Neon_lines_drawing_sports_arena_5df3ac64_1080p.mp4'
      );

      const pauseSpy = vi.spyOn(video!, 'pause').mockImplementation(() => {});
      const loadSpy = vi.spyOn(video!, 'load').mockImplementation(() => {});

      const skipBtn = container.querySelector('.intro-skip-pill') as HTMLButtonElement | null;
      expect(skipBtn).not.toBeNull();
      await fireEvent.click(skipBtn!);

      expect(onFinish).toHaveBeenCalledTimes(1);
      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(video!.getAttribute('src')).toBeNull();
      expect(loadSpy).toHaveBeenCalledTimes(1);

      // Flush the 280ms post-skip pointer-swallow listener so it cannot affect subsequent tests.
      vi.advanceTimersByTime(300);
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips IntroVideoOverlay auto-play without fetching media when Save-Data is active', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const prevConnection = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true }
    });

    try {
      const onFinish = vi.fn();
      const { container } = render(IntroVideoOverlay, {
        props: { onFinish }
      });

      await vi.waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
      const video = container.querySelector('video');
      expect(video?.getAttribute('src')).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: prevConnection
      });
    }
  });

  it('skips IntroVideoOverlay auto-play without fetching media when prefers-reduced-motion is active', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia;

    try {
      const onFinish = vi.fn();
      const { container } = render(IntroVideoOverlay, {
        props: { onFinish }
      });

      await vi.waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
      const video = container.querySelector('video');
      expect(video?.getAttribute('src')).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
