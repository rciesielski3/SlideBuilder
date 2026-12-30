import { expect, test, type Page } from '@playwright/test';
import type { PieceKind } from '../src/core/track';
import { expectState, openApp, openLevel, tapAnywhere, tapButton } from './helpers';

const PROGRESS_KEY = 'CapacitorStorage.slidebuilder.progress';
const TIMEOUT_MS = 20_000;
const FOURTH_LEVEL = 3;
const DONE = Object.fromEntries(
  ['w1-l01', 'w1-l02', 'w1-l03'].map((id) => [id, { stars: 3, bestScore: 500, attempts: 1 }]),
);

interface AudioWindow {
  slideBuilderAudio: { played: () => string[]; rideRunning: () => boolean };
  slideBuilder: { crashFrameAtMs?: number };
  fallAtMs?: number;
}

const played = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as AudioWindow).slideBuilderAudio.played());

const running = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as AudioWindow).slideBuilderAudio.rideRunning());

// everything the ride asked for after its start sound
const sinceStart = async (page: Page): Promise<string[]> => {
  const log = await played(page);
  return log.slice(log.lastIndexOf('start'));
};

const openFourth = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.evaluate(
    ([k, v]) => {
      localStorage.setItem(k, v);
    },
    [
      PROGRESS_KEY,
      JSON.stringify({ schemaVersion: 2, levels: DONE, rewards: ['cap'], look: {}, keyUnlocked: [], packs: [] }),
    ] as const,
  );
  await page.reload();
  await openLevel(page, FOURTH_LEVEL);
  await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l04' });
};

const build = async (page: Page, pieces: readonly PieceKind[]): Promise<void> => {
  for (const piece of pieces) await tapButton(page, piece);
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing' });
};

// the rider hits the slide about 0.5 s after leaving it and the ground 1.4 s after; the replay starts at 2.0 s
const FALL_BY_MS = 1000;

test.describe('sounds of a real ride', () => {
  for (const rate of [1, 4]) {
    test(`a rider thrown off the middle of the slide falls at the first hit, not with the replay, at ${String(rate)}x CPU slowdown`, async ({
      page,
    }) => {
      await openFourth(page);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      for (const piece of ['straight', 'straight', 'bump', 'bump'] as const) await tapButton(page, piece);
      await page.evaluate(() => {
        const w = window as unknown as AudioWindow;
        const watch = (): void => {
          if (w.fallAtMs === undefined && w.slideBuilderAudio.played().includes('fall')) w.fallAtMs = performance.now();
          requestAnimationFrame(watch);
        };
        watch();
      });
      await tapButton(page, 'ride');
      await expectState(page, { screen: 'score' }, TIMEOUT_MS);
      const { fallAt, crashAt } = await page.evaluate(() => {
        const w = window as unknown as AudioWindow;
        return { fallAt: w.fallAtMs, crashAt: w.slideBuilder.crashFrameAtMs };
      });
      expect(fallAt).toBeDefined();
      expect(crashAt).toBeDefined();
      expect((fallAt ?? 0) - (crashAt ?? 0)).toBeGreaterThanOrEqual(0);
      expect((fallAt ?? 0) - (crashAt ?? 0)).toBeLessThan(FALL_BY_MS);
      await expect.poll(() => sinceStart(page)).toEqual(['start', 'fall']);
    });
  }

  test('one hop: takeoff, then hopland, then feet and the three stars, with the loop running only while on the track', async ({
    page,
  }) => {
    await openFourth(page);
    await build(page, ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight']);
    await expect.poll(() => running(page)).toBe(true);
    await expectState(page, { screen: 'score' }, TIMEOUT_MS);
    await expect
      .poll(() => sinceStart(page))
      .toEqual(['start', 'takeoff', 'hopland', 'feet', 'star1', 'star2', 'star3']);
    expect(await running(page)).toBe(false);
  });

  test('two hops give two takeoffs and two landings in turn, all before the feet', async ({ page }) => {
    await openFourth(page);
    await build(page, ['curve-up', 'curve-down', 'bump', 'bump', 'curve-up']);
    await expectState(page, { screen: 'score' }, TIMEOUT_MS);
    await expect
      .poll(() => sinceStart(page))
      .toEqual(['start', 'takeoff', 'hopland', 'takeoff', 'hopland', 'feet', 'star1', 'star2', 'star3']);
  });

  test('a landing on the feet without a hop plays feet and the stars it earned', async ({ page }) => {
    await openApp(page);
    await build(page, ['curve-down', 'straight', 'straight']);
    await expectState(page, { screen: 'score' }, TIMEOUT_MS);
    await expect.poll(() => sinceStart(page)).toEqual(['start', 'feet', 'star1', 'star2', 'star3']);
    expect(await running(page)).toBe(false);
  });

  test('a crash plays one fall, stops the loop before it and plays no star for a ride with none', async ({ page }) => {
    await openApp(page);
    await build(page, ['curve-down', 'curve-down', 'curve-down']);
    await expectState(page, { screen: 'score' }, TIMEOUT_MS);
    await expect.poll(() => sinceStart(page)).toEqual(['start', 'fall']);
    expect(await running(page)).toBe(false);
  });

  test('a too fast finish falls once, and its star comes only with the result', async ({ page }) => {
    await openFourth(page);
    await build(page, ['straight', 'curve-down', 'curve-down', 'straight']);
    await expectState(page, { screen: 'score' }, TIMEOUT_MS);
    await expect.poll(() => sinceStart(page)).toEqual(['start', 'fall', 'star1']);
  });

  test('skipping plays the outcome and the stars once, without a hop or the loop', async ({ page }) => {
    await openFourth(page);
    await build(page, ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight']);
    await expect.poll(() => running(page)).toBe(true);
    await tapAnywhere(page);
    await expectState(page, { screen: 'score' });
    expect(await running(page)).toBe(false);
    await expect.poll(() => sinceStart(page)).toEqual(['start', 'feet', 'star1', 'star2', 'star3']);
  });
});
