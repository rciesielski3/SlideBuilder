import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    ...devices['Pixel 7 landscape'],
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm vite build --mode e2e && pnpm vite preview --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
  },
});
