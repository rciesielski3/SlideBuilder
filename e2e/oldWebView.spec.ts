import { expect, test, type Page } from '@playwright/test';
import pkg from '../package.json' with { type: 'json' };
import {
  debugState,
  expectMenu,
  expectState,
  openApp,
  tapAnywhere,
  tapButton,
  tapMenu,
  waitForScoreReady,
} from './helpers';

const MISSING = `
  delete Array.prototype.at;
  delete Array.prototype.findLast;
  delete Object.hasOwn;
  delete globalThis.CanvasRenderingContext2D?.prototype.roundRect;
`;
const WORKER_SCRIPT = /\/ragdoll\.worker-[\w-]+\.js$/;
const TITLE = 'Nie udało się uruchomić gry';
const RIDE_TIMEOUT_MS = 30_000;

test.use({ viewport: { width: 640, height: 360 } });

const collectErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
};

const canvasVisibility = (page: Page): Promise<string> =>
  page.locator('canvas').evaluate((canvas) => getComputedStyle(canvas).visibility);

test.describe('on a WebView without the newer built-ins', () => {
  let workerPatched = false;

  test.beforeEach(async ({ page }) => {
    workerPatched = false;
    await page.addInitScript(MISSING);
    // init scripts do not reach workers
    await page.route(WORKER_SCRIPT, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: MISSING + (await response.text()) });
      workerPatched = true;
    });
  });

  test('opens a level by tapping, builds, rides into a ragdoll crash and shows the result', async ({ page }) => {
    const errors = collectErrors(page);
    await openApp(page);
    const natives = await page.evaluate(() =>
      [
        Reflect.get(Array.prototype, 'at'),
        Reflect.get(Array.prototype, 'findLast'),
        Reflect.get(Object, 'hasOwn'),
        Reflect.get(CanvasRenderingContext2D.prototype, 'roundRect'),
      ].map((fn) => String(fn).includes('[native code]')),
    );
    expect(natives).toEqual([false, false, false, false]);

    for (let i = 0; i < 3; i++) await tapButton(page, 'curve-down');
    await tapButton(page, 'ride');
    await expectState(page, { screen: 'playing', outcome: 'flew-off' });
    await tapAnywhere(page);
    await expectState(page, { screen: 'score' }, RIDE_TIMEOUT_MS);
    await waitForScoreReady(page);
    expect((await debugState(page))?.ragdollFrames).toBeGreaterThan(0);

    await tapButton(page, 'levels');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
    await tapMenu(page, 'back');
    await expectMenu(page, { screen: 'worldMap' });
    expect(workerPatched).toBe(true);
    expect(errors).toEqual([]);
  });

  test('runs the polyfills in the built ragdoll worker before its warm-up', async ({ page }) => {
    const spawned = page.waitForEvent('worker');
    await openApp(page);
    const source = await (await page.request.get((await spawned).url())).text();
    // a static import would be evaluated ahead of the deletions
    expect(source).not.toMatch(/^\s*import\b/m);

    const first = await page.evaluate(
      (code) =>
        new Promise<unknown>((resolve) => {
          const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
          const worker = new Worker(url, { type: 'module' });
          worker.onmessage = ({ data }): void => {
            resolve(data);
          };
          worker.onerror = (event): void => {
            resolve({ type: 'crashed', message: event.message });
          };
        }),
      MISSING + source,
    );
    expect(first).toEqual({ type: 'ready' });
  });
});

const BROKEN_BOOTS = [
  {
    name: 'boot() rejects because #game is missing',
    script: `
      const find = Document.prototype.getElementById;
      Document.prototype.getElementById = function (id) { return id === 'game' ? null : find.call(this, id); };
    `,
    message: '#game is missing',
    uncaught: [],
  },
  {
    name: 'boot() rejects because ResizeObserver is missing',
    script: 'delete window.ResizeObserver;',
    message: 'ResizeObserver is not defined',
    uncaught: [],
  },
  {
    name: 'a Phaser scene throws while it draws',
    script: `CanvasRenderingContext2D.prototype.roundRect = () => { throw new Error('forced scene failure'); };`,
    message: 'forced scene failure',
    uncaught: ['forced scene failure'],
  },
];

test.describe('boot message', () => {
  for (const { name, script, message, uncaught } of BROKEN_BOOTS) {
    test(`is shown with the error and version when ${name}`, async ({ page }) => {
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(error.message));
      await page.addInitScript(script);
      await page.goto('/');
      await expect(page.getByText(TITLE)).toBeInViewport();
      await expect(page.getByText('Zaktualizuj Android System WebView i spróbuj ponownie.')).toBeInViewport();
      await expect(page.getByText(message)).toBeInViewport();
      await expect(page.getByText(`Wersja ${pkg.version}`)).toBeInViewport();
      expect(thrown).toEqual(uncaught);
    });
  }

  test('is absent when boot handles the errors itself: fonts fail to load and the save is corrupt', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      FontFaceSet.prototype.load = (): Promise<never> => Promise.reject(new Error('forced font failure'));
      localStorage.setItem('CapacitorStorage.slidebuilder.progress', '{');
    });
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    await expect.poll(() => canvasVisibility(page)).toBe('visible');
    const injected = await page.evaluate(async () => ({
      font: await document.fonts.load('16px sans-serif').catch((error: unknown) => String(error)),
      backup: localStorage.getItem('CapacitorStorage.slidebuilder.progress.corrupt'),
    }));
    expect(injected).toEqual({ font: 'Error: forced font failure', backup: '{' });
    await expect(page.getByText(TITLE)).toHaveCount(0);
  });

  test('is absent after a normal start, also when errors follow the first frame', async ({ page }) => {
    const thrown: string[] = [];
    page.on('pageerror', (error) => thrown.push(error.message));
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    await expect.poll(() => canvasVisibility(page)).toBe('visible');
    await expect(page.getByText(TITLE)).toHaveCount(0);

    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('late error');
      });
      void Promise.reject(new Error('late rejection'));
    });
    await expect.poll(() => [...thrown].sort()).toEqual(['late error', 'late rejection']);
    await expect(page.getByText(TITLE)).toHaveCount(0);
  });
});
