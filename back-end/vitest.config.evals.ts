import { defineConfig } from 'vitest/config';
import config from './vitest.config.js';

// Evals call the real model: slow and paid, so they run only on demand (`make evals`).
export default defineConfig({
  ...config,
  test: {
    ...config.test,
    include: ['evals/**/*.eval.ts'],
    reporters: ['langsmith/vitest/reporter'],
    testTimeout: 15 * 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
