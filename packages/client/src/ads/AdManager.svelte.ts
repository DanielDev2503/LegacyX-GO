import { Capacitor } from '@capacitor/core';
import { callTypedRpc, type PostgrestRequestConfig } from '@legacyx/core';
import { soundFX } from '../audio/SoundFX.js';
import { musicPlayer } from '../audio/MusicPlayer.svelte.js';
import { userProfile } from '../ui/state/userProfile.svelte.js';
import { trackEvent } from '../analytics/analytics.js';
import { DEFAULT_ADSENSE_CLIENT_ID, loadAdSenseScript } from './adsenseLoader.js';

export { DEFAULT_ADSENSE_CLIENT_ID };
export const DEFAULT_ADMOB_TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
export const DEFAULT_ADMOB_TEST_REWARDED_ID = 'ca-app-pub-3940256099942544/5224354917';
export const DEFAULT_SUPABASE_URL = 'https://jeopwutoxmaagxlebpsl.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_YLPCQO9kz0l9oFkuEPIXow_uRebEaEf';

export interface AdEnvConfig {
  testMode: boolean;
  adsenseClientId: string;
  adsenseSidebarSlot: string;
  admobTestMode: boolean;
  admobInterstitialId: string;
  admobRewardedId: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface TestAdOverlayState {
  kind: 'interstitial' | 'rewarded';
  durationSec: number;
  rewardAmount: number;
}

export interface RewardedAdStatusResponse {
  success: boolean;
  error?: string;
  used_today?: number;
  daily_limit?: number;
  remaining_today?: number;
  reward_amount?: number;
  cooldown_seconds_left?: number;
  coins?: number;
}

export interface AdManagerDeps {
  config?: Partial<AdEnvConfig>;
  isNative?: () => boolean;
  now?: () => number;
  fetchFn?: typeof fetch;
  getToken?: () => Promise<string | null>;
  isGuest?: () => boolean;
  isVerified?: () => boolean;
  setCoins?: (coins: number) => void;
  muteAudio?: () => void;
  restoreAudio?: () => void;
  showNativeInterstitial?: (adId: string, testing: boolean) => Promise<void>;
  showNativeRewarded?: (adId: string, testing: boolean) => Promise<boolean>;
  showWebH5Ad?: (kind: 'interstitial' | 'rewarded') => Promise<boolean>;
  loadAdSenseScript?: (clientId: string) => Promise<boolean>;
}

function nonEmpty(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  return fallback;
}

export function resolveAdEnvConfig(overrides?: Partial<AdEnvConfig>): AdEnvConfig {
  const rawTest = nonEmpty(import.meta.env?.VITE_AD_TEST_MODE, 'true').toLowerCase();
  const rawAdmobTest = nonEmpty(import.meta.env?.VITE_ADMOB_TEST_MODE, 'true').toLowerCase();
  return {
    testMode: overrides?.testMode ?? rawTest !== 'false',
    adsenseClientId:
      overrides?.adsenseClientId ??
      nonEmpty(import.meta.env?.VITE_ADSENSE_CLIENT_ID, DEFAULT_ADSENSE_CLIENT_ID),
    adsenseSidebarSlot:
      overrides?.adsenseSidebarSlot ?? nonEmpty(import.meta.env?.VITE_ADSENSE_SIDEBAR_SLOT, ''),
    admobTestMode: overrides?.admobTestMode ?? rawAdmobTest !== 'false',
    admobInterstitialId:
      overrides?.admobInterstitialId ??
      nonEmpty(
        import.meta.env?.VITE_ADMOB_ANDROID_INTERSTITIAL_ID,
        DEFAULT_ADMOB_TEST_INTERSTITIAL_ID
      ),
    admobRewardedId:
      overrides?.admobRewardedId ??
      nonEmpty(import.meta.env?.VITE_ADMOB_ANDROID_REWARDED_ID, DEFAULT_ADMOB_TEST_REWARDED_ID),
    supabaseUrl:
      overrides?.supabaseUrl ?? nonEmpty(import.meta.env?.VITE_SUPABASE_URL, DEFAULT_SUPABASE_URL),
    supabaseAnonKey:
      overrides?.supabaseAnonKey ??
      nonEmpty(import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY, DEFAULT_SUPABASE_PUBLISHABLE_KEY)
  };
}

function defaultIsNativePlatform(): boolean {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export class AdManager {
  public readonly config: AdEnvConfig;

  public usedToday = $state<number>(0);
  public dailyLimit = $state<number>(5);
  public rewardAmount = $state<number>(50);
  public cooldownSecondsLeft = $state<number>(0);
  public isShowingAd = $state<boolean>(false);
  public statusLoading = $state<boolean>(false);
  public lastNotice = $state<string | null>(null);
  public lastError = $state<string | null>(null);
  public testOverlay = $state<TestAdOverlayState | null>(null);

  public readonly remainingToday = $derived(Math.max(0, this.dailyLimit - this.usedToday));
  public readonly canClaimRewarded = $derived(
    this.remainingToday > 0 && this.cooldownSecondsLeft <= 0 && !this.isShowingAd
  );

  private readonly isNativeFn: () => boolean;
  private readonly nowFn: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly getTokenFn: () => Promise<string | null>;
  private readonly isGuestFn: () => boolean;
  private readonly isVerifiedFn: () => boolean;
  private readonly setCoinsFn: (coins: number) => void;
  private readonly customMuteAudio?: () => void;
  private readonly customRestoreAudio?: () => void;
  private readonly customNativeInterstitial?: (adId: string, testing: boolean) => Promise<void>;
  private readonly customNativeRewarded?: (adId: string, testing: boolean) => Promise<boolean>;
  private readonly customWebH5Ad?: (kind: 'interstitial' | 'rewarded') => Promise<boolean>;
  private readonly loadAdSenseScriptFn: (clientId: string) => Promise<boolean>;

  private lastInterstitialAtMs = 0;
  private admobInitialized = false;
  private pendingOverlayResolve: ((completed: boolean) => void) | null = null;
  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  // Audio snapshot before ad
  private prevSfxMuted = false;
  private prevMusicPlaying = false;
  private audioSuspendedByAd = false;

  constructor(deps: AdManagerDeps = {}) {
    this.config = resolveAdEnvConfig(deps.config);
    this.isNativeFn = deps.isNative ?? defaultIsNativePlatform;
    this.nowFn = deps.now ?? (() => Date.now());
    this.fetchFn = deps.fetchFn ?? ((...args) => fetch(...args));
    this.getTokenFn = deps.getToken ?? (() => userProfile.resolveFreshToken());
    this.isGuestFn = deps.isGuest ?? (() => userProfile.isGuest || !userProfile.isAuthenticated);
    this.isVerifiedFn = deps.isVerified ?? (() => Boolean(userProfile.isVerified));
    this.setCoinsFn =
      deps.setCoins ??
      ((coins: number) => {
        userProfile.setCoinsBalance(coins);
      });
    this.customMuteAudio = deps.muteAudio;
    this.customRestoreAudio = deps.restoreAudio;
    this.customNativeInterstitial = deps.showNativeInterstitial;
    this.customNativeRewarded = deps.showNativeRewarded;
    this.customWebH5Ad = deps.showWebH5Ad;
    this.loadAdSenseScriptFn =
      deps.loadAdSenseScript ?? ((clientId) => loadAdSenseScript(clientId));
  }

  public getInterstitialCooldownMs(): number {
    return this.config.testMode ? 15_000 : 90_000;
  }

  public muteGameAudioForAd(): void {
    if (this.audioSuspendedByAd) return;
    this.audioSuspendedByAd = true;
    if (this.customMuteAudio) {
      this.customMuteAudio();
      return;
    }
    this.prevSfxMuted = soundFX.isMuted;
    this.prevMusicPlaying = musicPlayer.isPlaying;
    soundFX.setMuted(true);
    if (this.prevMusicPlaying) {
      musicPlayer.pause();
    }
  }

  public restoreGameAudioAfterAd(): void {
    if (!this.audioSuspendedByAd) return;
    this.audioSuspendedByAd = false;
    if (this.customRestoreAudio) {
      this.customRestoreAudio();
      return;
    }
    soundFX.setMuted(this.prevSfxMuted);
    if (this.prevMusicPlaying && !this.prevSfxMuted) {
      void musicPlayer.tryAutoStart();
    }
  }

  private startCooldownTicker(): void {
    if (typeof window === 'undefined' || this.cooldownTimer) return;
    if (this.cooldownSecondsLeft <= 0) return;
    this.cooldownTimer = setInterval(() => {
      if (this.cooldownSecondsLeft <= 1) {
        this.cooldownSecondsLeft = 0;
        this.stopCooldownTicker();
      } else {
        this.cooldownSecondsLeft -= 1;
      }
    }, 1000);
  }

  public stopCooldownTicker(): void {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }

  private applyStatusPayload(data: RewardedAdStatusResponse): void {
    if (typeof data.used_today === 'number' && Number.isFinite(data.used_today)) {
      this.usedToday = Math.max(0, Math.floor(data.used_today));
    }
    if (
      typeof data.daily_limit === 'number' &&
      Number.isFinite(data.daily_limit) &&
      data.daily_limit > 0
    ) {
      this.dailyLimit = Math.floor(data.daily_limit);
    }
    if (
      typeof data.reward_amount === 'number' &&
      Number.isFinite(data.reward_amount) &&
      data.reward_amount > 0
    ) {
      this.rewardAmount = Math.floor(data.reward_amount);
    }
    if (
      typeof data.cooldown_seconds_left === 'number' &&
      Number.isFinite(data.cooldown_seconds_left)
    ) {
      this.cooldownSecondsLeft = Math.max(0, Math.ceil(data.cooldown_seconds_left));
      if (this.cooldownSecondsLeft > 0) {
        this.startCooldownTicker();
      } else {
        this.stopCooldownTicker();
      }
    }
    if (typeof data.coins === 'number' && Number.isFinite(data.coins)) {
      this.setCoinsFn(Math.max(0, Math.floor(data.coins)));
    }
  }

  private getSupabaseConfig(token: string): PostgrestRequestConfig {
    return {
      supabaseUrl: this.config.supabaseUrl,
      headers: {
        'Content-Type': 'application/json',
        apikey: this.config.supabaseAnonKey,
        Authorization: `Bearer ${token}`
      },
      fetchImpl: (input, init) => this.fetchFn(input, init)
    };
  }

  public async refreshRewardedStatus(): Promise<RewardedAdStatusResponse | null> {
    if (this.isGuestFn()) {
      return null;
    }
    const token = await this.getTokenFn();
    if (!token) return null;

    this.statusLoading = true;
    try {
      const res = await callTypedRpc(this.getSupabaseConfig(token), 'get_rewarded_ad_status', {});
      if (!res.ok) return null;
      const data = res.data as RewardedAdStatusResponse | null;
      if (data && data.success) {
        this.applyStatusPayload(data);
      }
      return data;
    } catch {
      return null;
    } finally {
      this.statusLoading = false;
    }
  }

  private async ensureAdMobInit(): Promise<
    typeof import('@capacitor-community/admob').AdMob | null
  > {
    try {
      const mod = await import('@capacitor-community/admob');
      if (!this.admobInitialized) {
        await mod.AdMob.initialize({
          initializeForTesting: this.config.admobTestMode
        });
        this.admobInitialized = true;
      }
      return mod.AdMob;
    } catch {
      return null;
    }
  }

  private openTestOverlay(kind: 'interstitial' | 'rewarded'): Promise<boolean> {
    return new Promise((resolve) => {
      this.pendingOverlayResolve = resolve;
      this.testOverlay = {
        kind,
        durationSec: kind === 'rewarded' ? 5 : 3,
        rewardAmount: this.rewardAmount
      };
    });
  }

  public resolveTestOverlay(completed: boolean): void {
    const resolver = this.pendingOverlayResolve;
    this.pendingOverlayResolve = null;
    this.testOverlay = null;
    resolver?.(Boolean(completed));
  }

  private async runWebH5AdBreak(kind: 'interstitial' | 'rewarded'): Promise<boolean> {
    if (this.customWebH5Ad) {
      return this.customWebH5Ad(kind);
    }
    if (this.config.testMode) {
      return this.openTestOverlay(kind);
    }
    if (typeof window === 'undefined' || this.isNativeFn()) {
      return false;
    }

    let scriptLoaded = false;
    try {
      scriptLoaded = await this.loadAdSenseScriptFn(this.config.adsenseClientId);
    } catch {
      scriptLoaded = false;
    }

    const w = window as unknown as {
      adBreak?: (opts: Record<string, unknown>) => void;
    };
    const adBreak = w.adBreak;
    if (!scriptLoaded || typeof adBreak !== 'function') {
      return false;
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (completed: boolean) => {
        if (settled) return;
        settled = true;
        resolve(completed);
      };

      const timeout = setTimeout(() => finish(false), 45_000);
      try {
        if (kind === 'rewarded') {
          let rewardEarned = false;
          adBreak({
            type: 'reward',
            name: 'lobby_reward_coins',
            beforeReward: (showAdFn: () => void) => showAdFn(),
            adViewed: () => {
              rewardEarned = true;
            },
            adDismissed: () => {
              clearTimeout(timeout);
              finish(false);
            },
            adBreakDone: () => {
              clearTimeout(timeout);
              finish(rewardEarned);
            }
          });
        } else {
          adBreak({
            type: 'next',
            name: 'room_left_interstitial',
            adBreakDone: () => {
              clearTimeout(timeout);
              finish(true);
            }
          });
        }
      } catch {
        clearTimeout(timeout);
        finish(false);
      }
    });
  }

  public async onRoomLeft(secondsInRoom: number): Promise<boolean> {
    if (secondsInRoom < 20 || this.isShowingAd) {
      return false;
    }
    const now = this.nowFn();
    if (
      this.lastInterstitialAtMs > 0 &&
      now - this.lastInterstitialAtMs < this.getInterstitialCooldownMs()
    ) {
      return false;
    }

    this.lastInterstitialAtMs = now;
    this.isShowingAd = true;
    this.muteGameAudioForAd();
    try {
      if (this.isNativeFn()) {
        if (this.customNativeInterstitial) {
          await this.customNativeInterstitial(
            this.config.admobInterstitialId,
            this.config.admobTestMode
          );
        } else {
          const AdMob = await this.ensureAdMobInit();
          if (AdMob) {
            await AdMob.prepareInterstitial({
              adId: this.config.admobInterstitialId,
              isTesting: this.config.admobTestMode
            });
            await AdMob.showInterstitial();
          } else if (this.config.testMode) {
            await this.openTestOverlay('interstitial');
          }
        }
      } else {
        await this.runWebH5AdBreak('interstitial');
      }
      return true;
    } catch {
      return false;
    } finally {
      this.restoreGameAudioAfterAd();
      this.isShowingAd = false;
    }
  }

  public async watchRewardedAdForCoins(): Promise<{
    ok: boolean;
    error?: string;
    coins?: number;
    rewardAmount?: number;
  }> {
    this.lastError = null;
    this.lastNotice = null;

    if (this.isGuestFn()) {
      const msg = 'Inicia sesión con una cuenta verificada para ganar monedas con anuncios.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }
    if (!this.isVerifiedFn()) {
      const msg = 'Debes verificar tu cuenta antes de reclamar monedas por anuncio.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }
    if (this.isShowingAd) {
      return { ok: false, error: 'Ya hay un anuncio en curso.' };
    }
    if (this.remainingToday <= 0) {
      const msg = `Has alcanzado el límite diario de ${this.dailyLimit} anuncios.`;
      this.lastError = msg;
      return { ok: false, error: msg };
    }
    if (this.cooldownSecondsLeft > 0) {
      const msg = `Espera ${this.cooldownSecondsLeft}s para ver otro anuncio.`;
      this.lastError = msg;
      return { ok: false, error: msg };
    }

    this.isShowingAd = true;
    this.muteGameAudioForAd();
    let adCompleted = false;

    try {
      if (this.isNativeFn()) {
        if (this.customNativeRewarded) {
          adCompleted = await this.customNativeRewarded(
            this.config.admobRewardedId,
            this.config.admobTestMode
          );
        } else {
          const mod = await import('@capacitor-community/admob').catch(() => null);
          const AdMob = mod ? await this.ensureAdMobInit() : null;
          if (mod && AdMob) {
            let earned = false;
            const listener = await AdMob.addListener(mod.RewardAdPluginEvents.Rewarded, () => {
              earned = true;
            });
            try {
              await AdMob.prepareRewardVideoAd({
                adId: this.config.admobRewardedId,
                isTesting: this.config.admobTestMode
              });
              const rewardItem = await AdMob.showRewardVideoAd();
              adCompleted =
                earned ||
                Boolean(
                  rewardItem && typeof rewardItem.amount === 'number' && rewardItem.amount > 0
                );
            } finally {
              await listener.remove().catch(() => {});
            }
          } else if (this.config.testMode) {
            adCompleted = await this.openTestOverlay('rewarded');
          }
        }
      } else {
        adCompleted = await this.runWebH5AdBreak('rewarded');
      }
    } catch {
      adCompleted = false;
    } finally {
      this.restoreGameAudioAfterAd();
      this.isShowingAd = false;
    }

    if (!adCompleted) {
      const msg = 'Anuncio cancelado. No se acreditaron monedas.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }

    const token = await this.getTokenFn();
    if (!token) {
      const msg = 'Sesión expirada. Inicia sesión nuevamente.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }

    try {
      const res = await callTypedRpc(this.getSupabaseConfig(token), 'claim_rewarded_ad_coins', {});
      const data = res.data as RewardedAdStatusResponse | null;
      if (!res.ok || !data?.success) {
        if (data) this.applyStatusPayload(data);
        const msg = data?.error || 'No se pudo acreditar la recompensa.';
        this.lastError = msg;
        return { ok: false, error: msg };
      }

      this.applyStatusPayload(data);
      const reward = data.reward_amount ?? this.rewardAmount;
      trackEvent('ad_rewarded_completed', {
        reward_amount: reward,
        platform: this.isNativeFn() ? 'android' : 'web'
      });
      this.lastNotice = `+${reward} monedas acreditadas.`;
      return { ok: true, coins: data.coins, rewardAmount: reward };
    } catch {
      const msg = 'Error de red al acreditar la recompensa.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }
  }
}

export const adManager = new AdManager();
