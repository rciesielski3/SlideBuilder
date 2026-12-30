import { defineConfig, devices } from '@playwright/test';
import { resolveE2ePort } from './scripts/e2e-port';

const PORT = String(resolveE2ePort(process.env, import.meta.dirname));
const HOST = '127.0.0.1';

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    ...devices['Pixel 7 landscape'],
    locale: 'pl-PL',
    // the dense-screen spec opts in; a 2.625 canvas makes every other spec ride too slowly on CI
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm exec jiti scripts/e2e-preflight.ts ${PORT} && pnpm vite build --mode e2e && pnpm vite preview --host ${HOST} --port ${PORT} --strictPort`,
    reuseExistingServer: false,
    // no `url`: Playwright would accept any server that answers there, ours or not
    wait: { stdout: new RegExp(`Local:\\s+http://${HOST.replaceAll('.', '\\.')}:${PORT}/`) },
  },
});
