import { describe, it, expect, vi, afterEach } from 'vitest';
import { AdManager } from '../../src/ads/AdManager.svelte.js';

describe('AdManager (unified web + Android monetization guardrails)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks guests from watching rewarded ads without mutating coins or calling RPC', async () => {
    const fetchSpy = vi.fn();
    const setCoins = vi.fn();
    const manager = new AdManager({
      isGuest: () => true,
      isVerified: () => false,
      fetchFn: fetchSpy as unknown as typeof fetch,
      setCoins,
      showWebH5Ad: vi.fn(async () => true)
    });

    const result = await manager.watchRewardedAdForCoins();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/inicia sesión/i);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setCoins).not.toHaveBeenCalled();
    manager.stopCooldownTicker();
  });

  it('never credits coins or calls claim RPC if rewarded ad is cancelled/dismissed', async () => {
    const fetchSpy = vi.fn();
    const setCoins = vi.fn();
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      isGuest: () => false,
      isVerified: () => true,
      isNative: () => false,
      getToken: async () => 'jwt-token',
      fetchFn: fetchSpy as unknown as typeof fetch,
      setCoins,
      muteAudio,
      restoreAudio,
      showWebH5Ad: vi.fn(async () => false)
    });

    const result = await manager.watchRewardedAdForCoins();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/cancelado/i);
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setCoins).not.toHaveBeenCalled();
    manager.stopCooldownTicker();
  });

  it('credits +50 coins, updates usedToday and sets 120s cooldown when rewarded ad finishes', async () => {
    const fetchSpy = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        used_today: 1,
        daily_limit: 5,
        reward_amount: 50,
        cooldown_seconds_left: 120,
        coins: 250
      })
    }));
    const setCoins = vi.fn();
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      isGuest: () => false,
      isVerified: () => true,
      isNative: () => false,
      getToken: async () => 'jwt-token',
      fetchFn: fetchSpy as unknown as typeof fetch,
      setCoins,
      muteAudio,
      restoreAudio,
      showWebH5Ad: vi.fn(async () => true)
    });

    const result = await manager.watchRewardedAdForCoins();
    expect(result.ok).toBe(true);
    expect(result.coins).toBe(250);
    expect(result.rewardAmount).toBe(50);
    expect(manager.usedToday).toBe(1);
    expect(manager.remainingToday).toBe(4);
    expect(manager.cooldownSecondsLeft).toBe(120);
    expect(setCoins).toHaveBeenCalledWith(250);
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/rpc/claim_rewarded_ad_coins');

    // Subsequent immediate attempt is blocked by cooldown
    const blocked = await manager.watchRewardedAdForCoins();
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/espera/i);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    manager.stopCooldownTicker();
  });

  it('enforces daily cap (5/5) before attempting to show an ad', async () => {
    const showAd = vi.fn(async () => true);
    const manager = new AdManager({
      isGuest: () => false,
      isVerified: () => true,
      getToken: async () => 'jwt-token',
      showWebH5Ad: showAd
    });
    manager.usedToday = 5;
    manager.dailyLimit = 5;
    manager.cooldownSecondsLeft = 0;

    const result = await manager.watchRewardedAdForCoins();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/límite diario/i);
    expect(showAd).not.toHaveBeenCalled();
    manager.stopCooldownTicker();
  });

  it('skips interstitial for short visits (<20s) and enforces cooldown across room leaves', async () => {
    let fakeNow = 100_000;
    const showWebH5Ad = vi.fn(async () => true);
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      config: { testMode: false },
      now: () => fakeNow,
      isNative: () => false,
      showWebH5Ad,
      muteAudio,
      restoreAudio
    });

    // Too short (<20s)
    expect(await manager.onRoomLeft(10)).toBe(false);
    expect(showWebH5Ad).not.toHaveBeenCalled();

    // Eligible (>=20s)
    expect(await manager.onRoomLeft(35)).toBe(true);
    expect(showWebH5Ad).toHaveBeenCalledTimes(1);
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);

    // Still inside 90s production cooldown
    fakeNow += 45_000;
    expect(await manager.onRoomLeft(40)).toBe(false);
    expect(showWebH5Ad).toHaveBeenCalledTimes(1);

    // After 90s cooldown expires
    fakeNow += 50_000;
    expect(await manager.onRoomLeft(30)).toBe(true);
    expect(showWebH5Ad).toHaveBeenCalledTimes(2);
    manager.stopCooldownTicker();
  });

  it('routes native Android ads through AdMob hooks and still restores audio on error', async () => {
    const nativeInterstitial = vi.fn(async () => {
      throw new Error('no fill');
    });
    const nativeRewarded = vi.fn(async () => false);
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      isNative: () => true,
      isGuest: () => false,
      isVerified: () => true,
      getToken: async () => 'jwt',
      muteAudio,
      restoreAudio,
      showNativeInterstitial: nativeInterstitial,
      showNativeRewarded: nativeRewarded
    });

    expect(await manager.onRoomLeft(30)).toBe(false);
    expect(nativeInterstitial).toHaveBeenCalledTimes(1);
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);

    const rewardRes = await manager.watchRewardedAdForCoins();
    expect(rewardRes.ok).toBe(false);
    expect(nativeRewarded).toHaveBeenCalledTimes(1);
    expect(muteAudio).toHaveBeenCalledTimes(2);
    expect(restoreAudio).toHaveBeenCalledTimes(2);
    manager.stopCooldownTicker();
  });

  it('loads AdSense on demand before invoking window.adBreak in production web mode', async () => {
    const callOrder: string[] = [];
    const adBreakSpy = vi.fn((opts: Record<string, unknown>) => {
      callOrder.push(`adBreak:${String(opts.type)}`);
      if (opts.type === 'reward') {
        (opts.beforeReward as (fn: () => void) => void)(() => {
          (opts.adViewed as () => void)();
          (opts.adBreakDone as () => void)();
        });
      } else {
        (opts.adBreakDone as () => void)();
      }
    });
    vi.stubGlobal('window', { adBreak: adBreakSpy });

    const loadAdSenseScript = vi.fn(async () => {
      callOrder.push('loadAdSenseScript');
      return true;
    });
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        used_today: 1,
        daily_limit: 5,
        reward_amount: 50,
        cooldown_seconds_left: 0,
        coins: 150
      })
    }));
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      config: { testMode: false },
      isNative: () => false,
      isGuest: () => false,
      isVerified: () => true,
      getToken: async () => 'jwt-token',
      fetchFn: fetchSpy as unknown as typeof fetch,
      setCoins: vi.fn(),
      muteAudio,
      restoreAudio,
      loadAdSenseScript
    });

    expect(await manager.onRoomLeft(35)).toBe(true);
    const rewardRes = await manager.watchRewardedAdForCoins();
    expect(rewardRes.ok).toBe(true);
    expect(loadAdSenseScript).toHaveBeenCalledTimes(2);
    expect(callOrder).toEqual([
      'loadAdSenseScript',
      'adBreak:next',
      'loadAdSenseScript',
      'adBreak:reward'
    ]);
    expect(muteAudio).toHaveBeenCalledTimes(2);
    expect(restoreAudio).toHaveBeenCalledTimes(2);

    vi.unstubAllGlobals();
    manager.stopCooldownTicker();
  });

  it('skips AdSense script loading in test mode and uses test overlay instead', async () => {
    const loadAdSenseScript = vi.fn(async () => true);
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      config: { testMode: true },
      isNative: () => false,
      muteAudio,
      restoreAudio,
      loadAdSenseScript
    });

    const exitPromise = manager.onRoomLeft(30);
    expect(manager.testOverlay?.kind).toBe('interstitial');
    manager.resolveTestOverlay(true);
    await expect(exitPromise).resolves.toBe(true);
    expect(loadAdSenseScript).not.toHaveBeenCalled();
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);
    manager.stopCooldownTicker();
  });

  it('falls back cleanly without blocking room exit or crediting coins when AdSense is blocked', async () => {
    vi.stubGlobal('window', {});
    const loadAdSenseScript = vi.fn(async () => false);
    const fetchSpy = vi.fn();
    const muteAudio = vi.fn();
    const restoreAudio = vi.fn();

    const manager = new AdManager({
      config: { testMode: false },
      isNative: () => false,
      isGuest: () => false,
      isVerified: () => true,
      getToken: async () => 'jwt-token',
      fetchFn: fetchSpy as unknown as typeof fetch,
      setCoins: vi.fn(),
      muteAudio,
      restoreAudio,
      loadAdSenseScript
    });

    // Room exit resolves promptly and restores audio
    expect(await manager.onRoomLeft(40)).toBe(true);
    expect(manager.isShowingAd).toBe(false);
    expect(muteAudio).toHaveBeenCalledTimes(1);
    expect(restoreAudio).toHaveBeenCalledTimes(1);

    // Rewarded ad fails gracefully without calling claim RPC
    const rewardRes = await manager.watchRewardedAdForCoins();
    expect(rewardRes.ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(muteAudio).toHaveBeenCalledTimes(2);
    expect(restoreAudio).toHaveBeenCalledTimes(2);

    vi.unstubAllGlobals();
    manager.stopCooldownTicker();
  });
});
