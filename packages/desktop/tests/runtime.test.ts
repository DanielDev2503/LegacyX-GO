import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isSteamDeckEnvironment,
  resolveClientDistPath,
  resolvePreloadPath
} from '../src/runtime.js';
import { getSteamClient, initSteamworks } from '../src/steam.js';

describe('@legacyx/desktop runtime helpers', () => {
  describe('isSteamDeckEnvironment', () => {
    it('returns false on standard desktop environments without Steam env vars', () => {
      expect(isSteamDeckEnvironment({})).toBe(false);
      expect(isSteamDeckEnvironment({ SteamDeck: '0' })).toBe(false);
      expect(isSteamDeckEnvironment({ NODE_ENV: 'production' })).toBe(false);
    });

    it('returns true when SteamDeck=1 is set', () => {
      expect(isSteamDeckEnvironment({ SteamDeck: '1' })).toBe(true);
    });

    it('returns true when SteamAppId is defined', () => {
      expect(isSteamDeckEnvironment({ SteamAppId: '480' })).toBe(true);
      expect(isSteamDeckEnvironment({ SteamAppId: '' })).toBe(true);
    });
  });

  describe('resolvePreloadPath', () => {
    it('resolves to CommonJS preload.cjs in the current dist directory', () => {
      const distDir = path.join('/workspace', 'packages', 'desktop', 'dist');
      expect(resolvePreloadPath(distDir)).toBe(path.join(distDir, 'preload.cjs'));
    });
  });

  describe('resolveClientDistPath', () => {
    it('resolves to the sibling @legacyx/client dist index.html', () => {
      const distDir = path.resolve('/workspace', 'packages', 'desktop', 'dist');
      expect(resolveClientDistPath(distDir)).toBe(
        path.resolve('/workspace', 'packages', 'client', 'dist', 'index.html')
      );
    });
  });

  describe('Steamworks fallback', () => {
    it('falls back to MockSteamClient when native Steam runtime is unavailable', async () => {
      const client = await initSteamworks(480);
      expect(client.isInitialized).toBe(false);
      expect(client.name).toBe('Offline Player');
      expect(client.unlockAchievement('FIRST_GOAL')).toBe(true);
      expect(getSteamClient()).toBe(client);
    });
  });
});
