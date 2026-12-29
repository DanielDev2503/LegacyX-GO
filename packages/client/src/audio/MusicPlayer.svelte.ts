import { gameUI } from '../ui/state/gameUI.svelte';
import { resolveApiUrl } from '../net/apiBase.js';

export interface MusicTrack {
  name: string;
  title: string;
  url: string;
}

class MusicPlayerManager {
  tracks = $state<MusicTrack[]>([]);
  lobbyTracks = $state<MusicTrack[]>([]);
  matchTracks = $state<MusicTrack[]>([]);
  currentTrackIndex = $state<number>(0);
  currentContext = $state<'lobby' | 'match'>('lobby');
  isPlaying = $state<boolean>(false);
  isLoading = $state<boolean>(false);
  lastError = $state<string | null>(null);

  currentTrack = $derived.by(() => {
    const pool = this.getActivePool();
    if (pool.length === 0) return null;
    const idx = ((this.currentTrackIndex % pool.length) + pool.length) % pool.length;
    return pool[idx] ?? null;
  });

  private audio: HTMLAudioElement | null = null;
  private fetchedOnce = false;
  private hasPickedInitialTrack = false;
  private lastMatchActive = false;
  private duckMultiplier = 1;
  private duckTimer: ReturnType<typeof setTimeout> | null = null;

  private getActivePool(context: 'lobby' | 'match' = this.currentContext): MusicTrack[] {
    if (context === 'match' && this.matchTracks.length > 0) return this.matchTracks;
    if (context === 'lobby' && this.lobbyTracks.length > 0) return this.lobbyTracks;
    return this.tracks;
  }

  private pickRandomIndex(excludeIndex?: number, excludeUrl?: string): number {
    const pool = this.getActivePool();
    if (pool.length <= 1) return 0;
    let candidate = Math.floor(Math.random() * pool.length);
    const sameAsIdx = excludeIndex !== undefined && candidate === excludeIndex;
    const sameAsUrl = excludeUrl && pool[candidate]?.url === excludeUrl;
    if (pool.length > 1 && (sameAsIdx || sameAsUrl)) {
      candidate = (candidate + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    }
    return candidate;
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      this.audio.loop = false;
      this.audio.addEventListener('ended', () => {
        if (
          this.getActivePool().length > 0 &&
          gameUI.settings.musicEnabled &&
          !gameUI.settings.isMuted
        ) {
          void this.nextTrack();
        } else {
          this.isPlaying = false;
        }
      });
      this.audio.addEventListener('play', () => {
        this.isPlaying = true;
      });
      this.audio.addEventListener('pause', () => {
        this.isPlaying = false;
      });
      this.audio.addEventListener('error', () => {
        this.isPlaying = false;
        this.lastError = 'No se pudo reproducir la pista.';
      });
    }
    return this.audio;
  }

  public computeTargetVolume(isMatchActive: boolean = this.lastMatchActive): number {
    if (gameUI.settings.isMuted || !gameUI.settings.musicEnabled) return 0;
    if (isMatchActive && !gameUI.settings.musicInMatch) return 0;
    const contextMultiplier = isMatchActive ? 0.5 : 1.0;
    return Math.max(
      0,
      Math.min(
        1,
        gameUI.settings.masterVolume *
          gameUI.settings.musicVolume *
          this.duckMultiplier *
          contextMultiplier
      )
    );
  }

  public duckForGoal(durationMs: number = 2200): void {
    this.duckMultiplier = 0.32;
    this.syncVolume(this.lastMatchActive);
    if (this.duckTimer) {
      clearTimeout(this.duckTimer);
    }
    this.duckTimer = setTimeout(
      () => {
        this.duckMultiplier = 1;
        this.duckTimer = null;
        this.syncVolume(this.lastMatchActive);
      },
      Math.max(400, durationMs)
    );
  }

  public syncVolume(isMatchActive: boolean = this.lastMatchActive): void {
    this.lastMatchActive = isMatchActive;
    const audio = this.audio;
    const targetVol = this.computeTargetVolume(isMatchActive);
    if (!audio) return;
    audio.volume = targetVol;
    if (targetVol <= 0.001 && !audio.paused) {
      audio.pause();
    }
  }

  public async setPlaybackContext(context: 'lobby' | 'match'): Promise<void> {
    const isMatch = context === 'match';
    const prevContext = this.currentContext;
    const prevUrl = this.currentTrack?.url;
    this.currentContext = context;
    this.lastMatchActive = isMatch;

    if (!this.fetchedOnce && typeof window !== 'undefined') {
      await this.refreshTracks();
    }

    const pool = this.getActivePool(context);
    if (prevContext !== context && pool.length > 0) {
      this.currentTrackIndex = this.pickRandomIndex(this.currentTrackIndex, prevUrl);
      this.hasPickedInitialTrack = true;
    }

    const targetVol = this.computeTargetVolume(isMatch);
    if (this.audio) {
      this.audio.volume = targetVol;
    }

    if (targetVol <= 0.001) {
      if (this.audio && !this.audio.paused) {
        this.audio.pause();
      }
      this.isPlaying = false;
      return;
    }

    if (pool.length > 0 && typeof window !== 'undefined') {
      await this.play(this.currentTrackIndex);
    }
  }

  public async refreshTracks(): Promise<MusicTrack[]> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return [];
    this.isLoading = true;
    this.lastError = null;
    try {
      const res = await fetch(resolveApiUrl('/api/media/list'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const mapValid = (arr: unknown): MusicTrack[] =>
        Array.isArray(arr)
          ? arr.filter((t: any) => t && typeof t.url === 'string' && typeof t.title === 'string')
          : [];
      const list = mapValid(data?.music);
      this.lobbyTracks = mapValid(data?.lobbyMusic);
      this.matchTracks = mapValid(data?.matchMusic);
      this.tracks = list;
      const pool = this.getActivePool();
      if (pool.length > 0 && !this.hasPickedInitialTrack) {
        this.currentTrackIndex = this.pickRandomIndex();
        this.hasPickedInitialTrack = true;
      } else if (this.currentTrackIndex >= pool.length) {
        this.currentTrackIndex = 0;
      }
      this.fetchedOnce = true;
      return pool;
    } catch {
      this.fetchedOnce = true;
      return this.getActivePool();
    } finally {
      this.isLoading = false;
    }
  }

  public async play(index?: number): Promise<void> {
    if (!this.fetchedOnce) {
      await this.refreshTracks();
    }
    const pool = this.getActivePool();
    if (pool.length === 0) return;

    if (typeof index === 'number' && Number.isFinite(index)) {
      const len = pool.length;
      this.currentTrackIndex = ((index % len) + len) % len;
    }

    const track = this.currentTrack;
    const audio = this.ensureAudio();
    if (!track || !audio) return;

    const targetVol = this.computeTargetVolume();
    audio.volume = targetVol;
    if (targetVol <= 0.001) {
      audio.pause();
      return;
    }

    const encodedTarget = track.url;
    if (!audio.src || !audio.src.endsWith(encodedTarget)) {
      audio.src = encodedTarget;
    }

    try {
      this.lastError = null;
      await audio.play();
      this.isPlaying = true;
    } catch {
      this.isPlaying = false;
    }
  }

  public pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this.isPlaying = false;
  }

  public isMusicMutedForContext(isMatchActive: boolean = this.lastMatchActive): boolean {
    if (gameUI.settings.isMuted || !gameUI.settings.musicEnabled) return true;
    if (isMatchActive && !gameUI.settings.musicInMatch) return true;
    return false;
  }

  public toggleMusicEnabled(isMatchActive: boolean = gameUI.currentScreen === 'IN_GAME'): boolean {
    const currentlyMuted = this.isMusicMutedForContext(isMatchActive);
    if (currentlyMuted) {
      gameUI.settings.musicEnabled = true;
      if (isMatchActive) {
        gameUI.settings.musicInMatch = true;
      }
      gameUI.saveSettings();
      this.syncVolume(isMatchActive);
      void this.play(this.currentTrackIndex);
      return true;
    }

    gameUI.settings.musicEnabled = false;
    gameUI.saveSettings();
    this.pause();
    return false;
  }

  public async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
      return;
    }
    await this.play();
  }

  public async nextTrack(): Promise<void> {
    const pool0 = this.getActivePool();
    if (pool0.length === 0) {
      await this.refreshTracks();
    }
    const pool = this.getActivePool();
    if (pool.length === 0) return;
    if (pool.length === 1) {
      await this.play(0);
      return;
    }
    await this.play(this.pickRandomIndex(this.currentTrackIndex));
  }

  public async prevTrack(): Promise<void> {
    const pool0 = this.getActivePool();
    if (pool0.length === 0) {
      await this.refreshTracks();
    }
    if (this.getActivePool().length === 0) return;
    await this.play(this.currentTrackIndex - 1);
  }

  public async tryAutoStart(): Promise<void> {
    if (!gameUI.settings.musicEnabled || gameUI.settings.isMuted) return;
    if (!this.fetchedOnce) {
      await this.refreshTracks();
    }
    if (this.getActivePool().length > 0 && !this.isPlaying) {
      await this.play(this.currentTrackIndex);
    }
  }
}

export const musicPlayer = new MusicPlayerManager();
