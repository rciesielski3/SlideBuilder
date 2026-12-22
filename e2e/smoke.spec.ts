import { expect, test, type Page } from '@playwright/test';
import type { DebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import { parseWorld } from '../src/core/levels';

const reference = parseWorld(w1Json).levels[0]?.reference ?? [];

interface DebugWindow {
  slideBuilder?: DebugState;
}

const debugState = (page: Page): Promise<DebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder);

type Expected = { readonly [K in keyof DebugState]?: unknown };

const expectState = (page: Page, expected: Expected, timeout?: number): Promise<void> =>
  expect.poll(() => debugState(page), timeout ? { timeout } : {}).toMatchObject(expected);

const READY_TIMEOUT_MS = 10_000;

const waitForScoreReady = async (page: Page): Promise<void> => {
  const started = Date.now();
  await expect
    .poll(() => debugState(page), { timeout: READY_TIMEOUT_MS, intervals: [50] })
    .toMatchObject({ scoreReady: true });
  // eslint-disable-next-line no-console -- CI logs show how long the score screen takes to get ready
  console.log(`score-ready after screen ${String(Date.now() - started)} ms`);
};

const tapButton = async (page: Page, id: ButtonId): Promise<void> => {
  const button = (await debugState(page))?.buttons.find((b) => b.id === id);
  if (!button) throw new Error(`no ${id} button on screen`);
  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
};

const openApp = async (page: Page): Promise<void> => {
  await page.goto('/');
  await expectState(page, { scene: 'ride', screen: 'build' });
};

const tapAnywhere = (page: Page): Promise<void> => page.touchscreen.tap(400, 120);

// far shorter than the whole playback of this track, so reaching the score in time proves the tap skipped
const SKIP_TIMEOUT_MS = 1500;

test('builds a track, rides it twice and returns to build with the track kept', async ({ page }) => {
  await openApp(page);
  await expectState(page, { scene: 'ride', screen: 'build', pieceCount: 0, rides: 0, levelId: 'w1-l01', budget: 3 });

  for (let i = 0; i < 3; i++) await tapButton(page, 'curve-down');
  await tapButton(page, 'straight');
  await expectState(page, { pieces: ['curve-down', 'curve-down', 'curve-down'] });
  await tapButton(page, 'undo');
  await tapButton(page, 'curve-down');
  const pieces = ['curve-down', 'curve-down', 'curve-down'] as const;
  await expectState(page, { pieces });
  await expectState(page, { screen: 'build', pieces });

  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', rides: 1, buttons: [], outcome: 'flew-off' });
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', rides: 1 }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);
  await expect.poll(async () => (await debugState(page))?.ragdollFrames).toBeGreaterThan(0);
  await expect.poll(async () => (await debugState(page))?.ragdollMs).toBeGreaterThan(0);
  const score = await debugState(page);
  expect(score?.score).toBeGreaterThan(0);
  expect(score?.ragdollFrames).toBeGreaterThan(0);
  expect(score?.rideMs).toBeGreaterThanOrEqual(0);

  await tapButton(page, 'build');
  await expectState(page, { screen: 'build', pieces, rides: 1 });
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', rides: 2 });
  const landscape = page.viewportSize();
  if (!landscape) throw new Error('expected a viewport');
  const canvasWidth = (): Promise<number> => page.locator('canvas').evaluate((c) => c.getBoundingClientRect().width);
  await page.setViewportSize({ width: landscape.height, height: landscape.width });
  await expect.poll(canvasWidth).toBe(landscape.height);
  await page.setViewportSize(landscape);
  await expect.poll(canvasWidth).toBe(landscape.width);
  await expectState(page, { screen: 'playing', rides: 2 });
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', rides: 2 }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);

  await tapButton(page, 'levels');
  await expectState(page, { screen: 'build', pieces, rides: 2 });
});

test('lands the rider on their feet after the track end and then shows the score', async ({ page }) => {
  await openApp(page);
  await tapButton(page, 'straight');
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', outcome: 'finished' });
  await expect.poll(async () => (await debugState(page))?.dismount?.result).toBe('landed');
  await expectState(page, { screen: 'score', ragdollFrames: 0 }, 6000);
});

test('clears the track at once for a short one and after confirmation for a longer one', async ({ page }) => {
  await openApp(page);
  await tapButton(page, 'straight');
  await tapButton(page, 'curve-down');
  await tapButton(page, 'clear');
  await expectState(page, { screen: 'build', pieceCount: 0, confirmingClear: false });

  for (let i = 0; i < 3; i++) await tapButton(page, 'straight');
  await tapButton(page, 'clear');
  await expectState(page, { pieceCount: 3, confirmingClear: true });
  expect((await debugState(page))?.buttons.map((b) => b.id)).toEqual(['cancel', 'confirm']);

  await tapButton(page, 'cancel');
  await expectState(page, { pieceCount: 3, confirmingClear: false });

  await tapButton(page, 'clear');
  await tapButton(page, 'confirm');
  await expectState(page, { screen: 'build', pieceCount: 0, pieces: [], confirmingClear: false });
});

test('plays level 1 with its reference track, earns three stars and keeps them after a reload', async ({ page }) => {
  await openApp(page);
  await expectState(page, { levelId: 'w1-l01', progress: { levels: {} } });
  expect((await debugState(page))?.buttons.map((b) => b.id)).toEqual([
    'straight',
    'curve-down',
    'undo',
    'clear',
    'ride',
  ]);

  for (const id of reference) await tapButton(page, id);
  await expectState(page, { pieces: reference, pieceCount: 3 });
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', outcome: 'finished' });
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', stars: 3, goalsMet: [true, true, true] }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);
  expect((await debugState(page))?.buttons.map((b) => b.id)).toEqual(['levels', 'build', 'next']);
  await expectState(page, { progress: { levels: { 'w1-l01': { stars: 3, attempts: 1 } } } });

  await page.reload();
  await expectState(page, { screen: 'build', levelId: 'w1-l02', progress: { levels: { 'w1-l01': { stars: 3 } } } });
});

test('goes on to level 2 with Next and counts the attempt of a fixed track once', async ({ page }) => {
  await openApp(page);
  for (const id of reference) await tapButton(page, id);
  await tapButton(page, 'ride');
  await tapAnywhere(page);
  await expectState(page, { screen: 'score' }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);
  await tapButton(page, 'next');
  await expectState(page, { screen: 'build', levelId: 'w1-l02', pieceCount: 0 });
  await expectState(page, { progress: { levels: { 'w1-l01': { attempts: 1 } } } });
});
