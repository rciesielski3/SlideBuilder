import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 20000,
    include: ['src/**/*.test.ts', 'capacitor.config.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/render/utils/**/*.ts', 'src/platform/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/core/index.ts'],
      reporter: ['text'],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
