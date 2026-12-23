import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    ...devices['Pixel 7 landscape'],
    locale: 'pl-PL',
    // the dense-screen spec opts in; a 2.625 canvas makes every other spec ride too slowly on CI
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm vite build --mode e2e && pnpm vite preview --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
  },
});
