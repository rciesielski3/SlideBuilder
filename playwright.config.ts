import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import { productionPort, resolveE2ePort } from './scripts/e2e-port';

const PORT = resolveE2ePort(process.env, import.meta.dirname);
const PROD_PORT = productionPort(PORT);
type WebServerConfig = Exclude<PlaywrightTestConfig['webServer'], undefined | unknown[]>;
const HOST = '127.0.0.1';
const PRODUCTION_SPEC = 'production.spec.ts';
const PRODUCTION_DIR = 'dist-production';

const server = (port: number, build: string, outDir?: string): WebServerConfig => ({
  command: `pnpm exec jiti scripts/e2e-preflight.ts ${String(port)} && ${build} && pnpm vite preview ${outDir ? `--outDir ${outDir} --bypass-lock ` : ''}--host ${HOST} --port ${String(port)} --strictPort`,
  reuseExistingServer: false,
  // no `url`: Playwright would accept any server that answers there, ours or not
  wait: { stdout: new RegExp(`Local:\\s+http://${HOST.replaceAll('.', '\\.')}:${String(port)}/`) },
});

export default defineConfig({
  testDir: 'e2e',
  use: {
    ...devices['Pixel 7 landscape'],
    locale: 'pl-PL',
    // the dense-screen spec opts in; a 2.625 canvas makes every other spec ride too slowly on CI
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'e2e', testIgnore: PRODUCTION_SPEC, use: { baseURL: `http://${HOST}:${String(PORT)}` } },
    { name: 'production', testMatch: PRODUCTION_SPEC, use: { baseURL: `http://${HOST}:${String(PROD_PORT)}` } },
  ],
  // the production project drives the real player's bundle: no --mode e2e, so no debug state and no fake plugins
  webServer: [
    server(PORT, 'pnpm vite build --mode e2e'),
    server(PROD_PORT, `pnpm vite build --outDir ${PRODUCTION_DIR}`, PRODUCTION_DIR),
  ],
});
