import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Resolve package imports against source even when dist is missing or stale.
const src = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^#src\//, replacement: src },
      { find: /^#(config|modules|shared)\//, replacement: src + '$1/' },
    ],
  },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
});
