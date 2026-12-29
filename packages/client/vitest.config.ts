import { mergeConfig, defineConfig } from 'vitest/config';
import { svelteTesting } from '@testing-library/svelte/vite';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    plugins: [svelteTesting()],
    resolve: {
      conditions: ['browser']
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      exclude: ['tests-e2e/**', 'node_modules/**'],
      setupFiles: ['./tests/setup.ts']
    }
  })
);
