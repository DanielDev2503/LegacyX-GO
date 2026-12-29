import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

const serverConditions = ['@legacyx/source', ...defaultServerConditions];

export default defineConfig({
  resolve: {
    conditions: serverConditions
  },
  ssr: {
    resolve: {
      conditions: serverConditions,
      externalConditions: serverConditions
    }
  }
});
