import path from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import sharedConfig from './vitest.shared.ts';
import clientViteConfig from './packages/client/vite.config.ts';

const REPO_ROOT = import.meta.dirname;
const CLIENT_ISOLATED_TESTS = [
  'tests/ads/adsenseLoader.test.ts',
  'tests/analytics/analytics.test.ts',
  'tests/native/playGames.test.ts',
  'tests/ui/mobileRuntimeAndState.test.ts'
];

export default defineConfig({
  test: {
    projects: [
      mergeConfig(sharedConfig, {
        root: path.resolve(REPO_ROOT, 'packages/core'),
        test: {
          name: '@legacyx/core',
          include: ['tests/**/*.test.ts'],
          testTimeout: 15000,
          isolate: false
        }
      }),
      mergeConfig(sharedConfig, {
        root: path.resolve(REPO_ROOT, 'packages/server'),
        test: {
          name: '@legacyx/server',
          include: ['tests/**/*.test.ts'],
          isolate: false
        }
      }),
      mergeConfig(clientViteConfig, {
        root: path.resolve(REPO_ROOT, 'packages/client'),
        test: {
          name: '@legacyx/client',
          include: ['tests/**/*.test.ts'],
          exclude: [...CLIENT_ISOLATED_TESTS],
          setupFiles: ['tests/setup.ts'],
          testTimeout: 30000,
          isolate: false
        }
      }),
      mergeConfig(clientViteConfig, {
        root: path.resolve(REPO_ROOT, 'packages/client'),
        test: {
          name: '@legacyx/client:isolated',
          include: [...CLIENT_ISOLATED_TESTS],
          testTimeout: 30000,
          isolate: true
        }
      })
    ]
  }
});
