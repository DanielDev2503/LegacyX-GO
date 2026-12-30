import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isSteamDeckEnvironment,
  isSteamManagedBuild,
  resolveClientDistPath,
  resolvePreloadPath,
  shouldEnableAutoUpdater
} from '../src/runtime.js';
import clientViteConfig from '../../client/vite.config.js';

describe('@legacyx/desktop runtime helpers', () => {
  describe('isSteamDeckEnvironment', () => {
    it('returns false on standard desktop and non-Deck Steam PC environments', () => {
      expect(isSteamDeckEnvironment({})).toBe(false);
      expect(isSteamDeckEnvironment({ SteamDeck: '0' })).toBe(false);
      expect(isSteamDeckEnvironment({ SteamTenfoot: '0' })).toBe(false);
      expect(isSteamDeckEnvironment({ SteamAppId: '480' })).toBe(false);
      expect(isSteamDeckEnvironment({ NODE_ENV: 'production' })).toBe(false);
    });

    it('returns true when SteamDeck=1 is set', () => {
      expect(isSteamDeckEnvironment({ SteamDeck: '1' })).toBe(true);
    });

    it('returns true when SteamTenfoot=1 is set', () => {
      expect(isSteamDeckEnvironment({ SteamTenfoot: '1' })).toBe(true);
    });
  });

  describe('isSteamManagedBuild & shouldEnableAutoUpdater', () => {
    it('detects Steam-managed builds via SteamAppId', () => {
      expect(isSteamManagedBuild({})).toBe(false);
      expect(isSteamManagedBuild({ SteamAppId: '' })).toBe(false);
      expect(isSteamManagedBuild({ SteamAppId: '   ' })).toBe(false);
      expect(isSteamManagedBuild({ SteamAppId: '123456' })).toBe(true);
    });

    it('enables auto-updater only on packaged non-Steam builds', () => {
      expect(shouldEnableAutoUpdater(false, {})).toBe(false);
      expect(shouldEnableAutoUpdater(true, { SteamAppId: '123456' })).toBe(false);
      expect(shouldEnableAutoUpdater(true, {})).toBe(true);
      expect(shouldEnableAutoUpdater(true, { SteamAppId: '' })).toBe(true);
    });
  });

  describe('resolvePreloadPath', () => {
    it('resolves to CommonJS preload.cjs in the current dist directory', () => {
      const distDir = path.join('/workspace', 'packages', 'desktop', 'dist');
      expect(resolvePreloadPath(distDir)).toBe(path.join(distDir, 'preload.cjs'));
    });
  });

  describe('resolveClientDistPath', () => {
    it('resolves to the sibling @legacyx/client dist index.html when unpackaged', () => {
      const distDir = path.resolve('/workspace', 'packages', 'desktop', 'dist');
      expect(resolveClientDistPath(distDir)).toBe(
        path.resolve('/workspace', 'packages', 'client', 'dist', 'index.html')
      );
      expect(
        resolveClientDistPath(distDir, {
          isPackaged: false,
          resourcesPath: '/opt/LegacyX-GO/resources'
        })
      ).toBe(path.resolve('/workspace', 'packages', 'client', 'dist', 'index.html'));
    });

    it('resolves to client/index.html inside process.resourcesPath when packaged', () => {
      const distDir = path.resolve('/opt/LegacyX-GO/resources/app.asar/dist');
      const resourcesPath = path.resolve('/opt/LegacyX-GO/resources');
      expect(resolveClientDistPath(distDir, { isPackaged: true, resourcesPath })).toBe(
        path.join(resourcesPath, 'client', 'index.html')
      );
    });
  });

  describe('Vite desktop build mode', () => {
    it('uses relative base "./" in desktop mode and "/" for web builds', async () => {
      expect(typeof clientViteConfig).toBe('function');
      if (typeof clientViteConfig !== 'function') return;

      const desktopConfig = await clientViteConfig({ command: 'build', mode: 'desktop' });
      const webConfig = await clientViteConfig({ command: 'build', mode: 'production' });

      expect(desktopConfig.base).toBe('./');
      expect(webConfig.base).toBe('/');
    });
  });
});
