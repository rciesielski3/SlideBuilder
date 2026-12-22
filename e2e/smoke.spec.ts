import { expect, test, type Page } from '@playwright/test';
import type { DebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';

interface DebugWindow {
  slideBuilder?: DebugState;
}

const debugState = (page: Page): Promise<DebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder);

const expectState = (page: Page, expected: Partial<DebugState>, timeout?: number): Promise<void> =>
  expect.poll(() => debugState(page), timeout ? { timeout } : {}).toMatchObject(expected);

const tapButton = async (page: Page, id: ButtonId): Promise<void> => {
  const button = (await debugState(page))?.buttons.find((b) => b.id === id);
  if (!button) throw new Error(`no ${id} button on screen`);
  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
};

const tapAnywhere = (page: Page): Promise<void> => page.touchscreen.tap(400, 120);

// far shorter than the whole playback of this track, so reaching the score in time proves the tap skipped
const SKIP_TIMEOUT_MS = 1500;

test('builds a track, rides it twice and returns to build with the track kept', async ({ page }) => {
  await page.goto('/');
  await expectState(page, { scene: 'ride', screen: 'build', pieceCount: 0, rides: 0 });

  await tapButton(page, 'straight');
  await tapButton(page, 'curve-up');
  await tapButton(page, 'straight');
  await expectState(page, { pieces: ['straight', 'curve-up', 'straight'] });
  await tapButton(page, 'undo');
  await expectState(page, { pieces: ['straight', 'curve-up'] });
  await tapButton(page, 'bump');
  const pieces = ['straight', 'curve-up', 'bump'] as const;
  await expectState(page, { screen: 'build', pieces });

  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', rides: 1, buttons: [], outcome: 'flew-off' });
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', rides: 1 }, SKIP_TIMEOUT_MS);
  await expectState(page, { scoreReady: true });
  await expect.poll(async () => (await debugState(page))?.ragdollFrames).toBeGreaterThan(0);
  await expect.poll(async () => (await debugState(page))?.ragdollMs).toBeGreaterThan(0);
  const score = await debugState(page);
  expect(score?.score).toBeGreaterThan(0);
  expect(score?.ragdollFrames).toBeGreaterThan(0);
  expect(score?.rideMs).toBeGreaterThanOrEqual(0);

  await tapAnywhere(page);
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
  await expectState(page, { scoreReady: true });

  await tapButton(page, 'build');
  await expectState(page, { screen: 'build', pieces, rides: 2 });
});
