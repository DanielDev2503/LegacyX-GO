import path from 'node:path';
import { defaultClientConditions } from 'vite';
import { defineConfig, mergeConfig } from 'vitest/config';
import { svelteTesting } from '@testing-library/svelte/vite';
import sharedConfig from './vitest.shared.ts';
import clientViteConfig from './packages/client/vite.config.ts';

const REPO_ROOT = import.meta.dirname;
const CLIENT_ISOLATED_TESTS = [
  'tests/ads/adsenseLoader.test.ts',
  'tests/analytics/analytics.test.ts',
  'tests/native/playGames.test.ts',
  'tests/ui/mobileRuntimeAndState.test.ts'
];
const clientConditions = ['browser', '@legacyx/source', ...defaultClientConditions];
const resolvedClientViteConfig =
  typeof clientViteConfig === 'function'
    ? clientViteConfig({ command: 'serve', mode: 'test' })
    : clientViteConfig;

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
      mergeConfig(sharedConfig, {
        root: path.resolve(REPO_ROOT, 'packages/desktop'),
        test: {
          name: '@legacyx/desktop',
          include: ['tests/**/*.test.ts']
        }
      }),
      mergeConfig(resolvedClientViteConfig, {
        root: path.resolve(REPO_ROOT, 'packages/client'),
        plugins: [svelteTesting()],
        resolve: {
          conditions: clientConditions
        },
        test: {
          name: '@legacyx/client',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          exclude: ['tests-e2e/**', 'node_modules/**', ...CLIENT_ISOLATED_TESTS],
          setupFiles: ['tests/setup.ts'],
          testTimeout: 30000,
          isolate: false
        }
      }),
      mergeConfig(resolvedClientViteConfig, {
        root: path.resolve(REPO_ROOT, 'packages/client'),
        plugins: [svelteTesting()],
        resolve: {
          conditions: clientConditions
        },
        test: {
          name: '@legacyx/client:isolated',
          environment: 'node',
          include: [...CLIENT_ISOLATED_TESTS],
          exclude: ['tests-e2e/**', 'node_modules/**'],
          testTimeout: 30000,
          isolate: true
        }
      })
    ]
  }
});
