import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DEV_STEAM_APP_ID,
  getSteamClient,
  initSteamworks,
  resolveSteamAppId
} from '../src/steam.js';

describe('@legacyx/desktop Steamworks adapter', () => {
  afterEach(() => {
    getSteamClient().shutdown();
    vi.restoreAllMocks();
  });

  describe('resolveSteamAppId', () => {
    it('defaults to test AppID 480 in non-production environments', () => {
      expect(resolveSteamAppId(undefined, { NODE_ENV: 'development' })).toEqual({
        appId: DEFAULT_DEV_STEAM_APP_ID,
        isMockAllowed: true
      });
    });

    it('reads STEAM_APP_ID from environment and validates positive integers', () => {
      expect(
        resolveSteamAppId(undefined, { NODE_ENV: 'production', STEAM_APP_ID: '294100' })
      ).toEqual({
        appId: 294100,
        isMockAllowed: false
      });

      const invalid = resolveSteamAppId(undefined, {
        NODE_ENV: 'production',
        STEAM_APP_ID: 'not-a-number'
      });
      expect(invalid.appId).toBeNull();
      expect(invalid.error).toContain('Invalid STEAM_APP_ID');
    });

    it('rejects missing AppID or test AppID 480 in production unless ALLOW_MOCK_STEAM=true', () => {
      const missingInProd = resolveSteamAppId(undefined, { NODE_ENV: 'production' });
      expect(missingInProd.appId).toBeNull();
      expect(missingInProd.isMockAllowed).toBe(false);
      expect(missingInProd.error).toContain('STEAM_APP_ID is required');

      const testIdInProd = resolveSteamAppId(undefined, {
        NODE_ENV: 'production',
        STEAM_APP_ID: '480'
      });
      expect(testIdInProd.appId).toBeNull();
      expect(testIdInProd.isMockAllowed).toBe(false);
      expect(testIdInProd.error).toContain('480');

      const allowedInProd = resolveSteamAppId(undefined, {
        NODE_ENV: 'production',
        ALLOW_MOCK_STEAM: 'true'
      });
      expect(allowedInProd).toEqual({
        appId: DEFAULT_DEV_STEAM_APP_ID,
        isMockAllowed: true
      });
    });
  });

  describe('initSteamworks', () => {
    it('falls back to MockSteamClient in development when native SDK is unavailable', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const client = await initSteamworks(undefined, {
        env: { NODE_ENV: 'development' },
        loadSteamworks: async () => {
          throw new Error('Steam client not running');
        },
        forceReinit: true
      });

      expect(client.isInitialized).toBe(false);
      expect(client.name).toBe('Offline Player');
      expect(client.unlockAchievement('FIRST_GOAL')).toBe(true);
      expect(getSteamClient()).toBe(client);
      expect(warnSpy).toHaveBeenCalled();
    });

    it('logs an error and returns an uninitialized disabled client in production when STEAM_APP_ID is missing', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const client = await initSteamworks(undefined, {
        env: { NODE_ENV: 'production' },
        forceReinit: true
      });

      expect(client.isInitialized).toBe(false);
      expect(client.name).toBeUndefined();
      expect(client.steamId).toBeUndefined();
      expect(client.unlockAchievement('FIRST_GOAL')).toBe(false);
      expect(client.setStat('GOALS', 1)).toBe(false);
      expect(errorSpy).toHaveBeenCalled();
    });

    it('logs native initialization errors in production without falling back to Offline Player', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const client = await initSteamworks(undefined, {
        env: { NODE_ENV: 'production', STEAM_APP_ID: '123456' },
        loadSteamworks: async () => {
          throw new Error('SteamAPI_Init failed');
        },
        forceReinit: true
      });

      expect(client.isInitialized).toBe(false);
      expect(client.name).toBeUndefined();
      expect(client.unlockAchievement('FIRST_GOAL')).toBe(false);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('123456'));
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('SteamAPI_Init failed'));
    });

    it('initializes native Steamworks client when SDK succeeds with configured AppID', async () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const activate = vi.fn().mockReturnValue(true);
      const setInt = vi.fn().mockReturnValue(true);
      const init = vi.fn().mockReturnValue({
        localplayer: {
          getSteamId: () => ({ steamId64: 76561198000000000n }),
          getName: () => 'LegacyPlayer'
        },
        achievement: { activate },
        stats: { setInt }
      });

      const client = await initSteamworks(undefined, {
        env: { NODE_ENV: 'production', STEAM_APP_ID: '987654' },
        loadSteamworks: async () => ({ init }),
        forceReinit: true
      });

      expect(init).toHaveBeenCalledWith(987654);
      expect(client.isInitialized).toBe(true);
      expect(client.appId).toBe(987654);
      expect(client.steamId).toBe('76561198000000000');
      expect(client.name).toBe('LegacyPlayer');
      expect(client.unlockAchievement('FIRST_GOAL')).toBe(true);
      expect(client.setStat('MATCHES_WON', 5)).toBe(true);
      expect(activate).toHaveBeenCalledWith('FIRST_GOAL');
      expect(setInt).toHaveBeenCalledWith('MATCHES_WON', 5);
      expect(logSpy).toHaveBeenCalled();
    });

    it('allows MockSteamClient in production when ALLOW_MOCK_STEAM=true', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const client = await initSteamworks(undefined, {
        env: { NODE_ENV: 'production', ALLOW_MOCK_STEAM: 'true' },
        loadSteamworks: async () => null,
        forceReinit: true
      });

      expect(client.isInitialized).toBe(false);
      expect(client.name).toBe('Offline Player');
      expect(warnSpy).toHaveBeenCalled();
    });
  });
});
