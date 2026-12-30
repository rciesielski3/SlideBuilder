import { expect, test, type Page } from '@playwright/test';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import w2Json from '../src/content/worlds/w2.json' with { type: 'json' };
import { parseWorld } from '../src/core/levels';
import {
  debugState,
  menuState,
  expectMenu,
  tapMenu,
  openLevel,
  expectState,
  READY_TIMEOUT_MS,
  waitForScoreReady,
  tapButton,
  openApp,
  tapAnywhere,
} from './helpers';
import { swipe } from './swipe';

const reference = parseWorld(w1Json).levels[0]?.reference ?? [];

// far shorter than the whole playback of this track, so reaching the score in time proves the tap skipped
const SKIP_TIMEOUT_MS = 1500;
const RESULT_TIMEOUT_MS = 15000;

test.use({ viewport: { width: 640, height: 360 } });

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
  await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
});

test('lands the rider on their feet after the track end and then shows the score', async ({ page }) => {
  await openApp(page);
  await tapButton(page, 'straight');
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', outcome: 'finished' });
  await expect.poll(async () => (await debugState(page))?.dismount?.result).toBe('landed');
  await expectState(page, { screen: 'score', ragdollFrames: 0 }, RESULT_TIMEOUT_MS);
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
  expect((await debugState(page))?.buttons.map((b) => b.id)).toEqual(['confirm', 'cancel']);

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
    'back',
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
  await expectMenu(page, { scene: 'menu', screen: 'home', progress: { levels: { 'w1-l01': { stars: 3 } } } });
  await openLevel(page, 1);
  await expectState(page, { screen: 'build', levelId: 'w1-l02' });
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

test('walks one journey: home to level 1, three stars, Next to level 2, restart, progress kept', async ({ page }) => {
  await page.goto('/');
  await openLevel(page);
  await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l01', progress: { levels: {} } });

  await finishRide(page, reference);
  await expectState(page, { screen: 'score', stars: 3, goalsMet: [true, true, true] });
  await tapButton(page, 'next');
  await expectState(page, { screen: 'build', levelId: 'w1-l02', pieceCount: 0 });

  await page.reload();
  await expectMenu(page, {
    scene: 'menu',
    screen: 'home',
    progress: { levels: { 'w1-l01': { stars: 3, attempts: 1 } } },
  });
  await tapMenu(page, 'play');
  await expectMenu(page, { screen: 'worldMap' });
  await tapMenu(page, 'world:w1');
  await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
  const items = (await menuState(page))?.items ?? [];
  expect(items.find((i) => i.id === 'level:0')).toMatchObject({ stars: 3, look: 'card' });
  expect(items.find((i) => i.id === 'level:1')).toMatchObject({ stars: 0, look: 'selected' });
  expect(items.find((i) => i.id === 'level:2')).toMatchObject({ look: 'locked' });
});

test('keeps one star after a reload and shows it with level 2 open in the level select', async ({ page }) => {
  await openApp(page);
  await tapButton(page, 'straight');
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing', outcome: 'finished' });
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', stars: 1, goalsMet: [true, false, false] }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);
  await expectState(page, { progress: { levels: { 'w1-l01': { stars: 1 } } } });

  await page.reload();
  await expectMenu(page, { screen: 'home', progress: { levels: { 'w1-l01': { stars: 1 } } } });
  await tapMenu(page, 'play');
  await tapMenu(page, 'world:w1');
  await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
  const items = (await menuState(page))?.items ?? [];
  expect(items.find((i) => i.id === 'level:0')).toMatchObject({ stars: 1, look: 'card' });
  expect(items.find((i) => i.id === 'level:1')).toMatchObject({ stars: 0, look: 'selected' });
  expect(items.find((i) => i.id === 'level:2')).toMatchObject({ look: 'locked' });
});

test('reads progress saved by the previous build: level 1 at three stars, level 2 open, nothing rewritten', async ({
  page,
}) => {
  const saved = JSON.stringify({
    schemaVersion: 1,
    levels: { 'w1-l01': { stars: 3, bestScore: 280, attempts: 2 } },
    rewards: [],
  });
  await page.addInitScript((value) => {
    window.localStorage.setItem('CapacitorStorage.slidebuilder.progress', value);
  }, saved);
  await page.goto('/');
  await expectMenu(page, { screen: 'home', progress: { levels: { 'w1-l01': { stars: 3, bestScore: 280 } } } });
  await tapMenu(page, 'play');
  await tapMenu(page, 'world:w1');
  await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
  const items = (await menuState(page))?.items ?? [];
  expect(items.find((i) => i.id === 'level:0')).toMatchObject({ stars: 3, look: 'card' });
  expect(items.find((i) => i.id === 'level:1')).toMatchObject({ stars: 0, look: 'selected' });
  expect(items.find((i) => i.id === 'level:2')).toMatchObject({ look: 'locked' });
  expect(await page.evaluate(() => window.localStorage.getItem('CapacitorStorage.slidebuilder.progress'))).toBe(saved);
});

test('returns to the level select with Levels, keeps the earned stars and opens the level again', async ({ page }) => {
  await openApp(page);
  for (const id of reference) await tapButton(page, id);
  await tapButton(page, 'ride');
  await tapAnywhere(page);
  await expectState(page, { screen: 'score', stars: 3 }, SKIP_TIMEOUT_MS);
  await waitForScoreReady(page);
  await tapButton(page, 'levels');
  await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
  const items = (await menuState(page))?.items ?? [];
  expect(items.find((i) => i.id === 'level:0')).toMatchObject({ stars: 3 });
  expect(items.find((i) => i.id === 'level:1')).toMatchObject({ look: 'selected', tappable: true });

  await tapMenu(page, 'level:0');
  await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l01', pieceCount: 0 });
  await expectState(page, { progress: { levels: { 'w1-l01': { stars: 3 } } } });
});

test.describe('menus', () => {
  test('keeps the canvas hidden until its first frame, so the sky host shows instead of a black canvas', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { canvasVisibility: seen });
      new MutationObserver(() => {
        const canvas = document.querySelector('canvas');
        if (canvas && seen.length === 0) seen.push(getComputedStyle(canvas).visibility);
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    expect(await page.evaluate(() => (window as { canvasVisibility?: string[] }).canvasVisibility)).toEqual(['hidden']);
    await expect.poll(() => page.locator('canvas').evaluate((c) => getComputedStyle(c).visibility)).toBe('visible');
  });

  test('walks home, world map and level select, and starts level 1 in the ride scene', async ({ page }) => {
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    expect((await menuState(page))?.items.map((i) => i.id)).toEqual(['play', 'look', 'settings']);

    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap' });
    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
    const cells = (await menuState(page))?.items.filter((i) => i.id.startsWith('level:')) ?? [];
    expect(cells).toHaveLength(10);

    await tapMenu(page, 'level:0');
    await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l01' });
    await tapButton(page, 'straight');
    await tapButton(page, 'ride');
    await expectState(page, { screen: 'playing' });
  });

  test('keeps a locked level closed and does not react to the coming soon card', async ({ page }) => {
    await page.goto('/');
    await expectMenu(page, { screen: 'home' });
    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap', page: 0, pages: 2 });
    await tapMenu(page, 'page:next');
    await expectMenu(page, { screen: 'worldMap', page: 1, settled: true });
    const soon = (await menuState(page))?.items.find((i) => i.id === 'soon');
    expect(soon).toMatchObject({ look: 'soon', tappable: false });
    expect((await menuState(page))?.items.filter((i) => i.look === 'soon')).toHaveLength(1);
    await tapMenu(page, 'soon');
    await expectMenu(page, { screen: 'worldMap', page: 1 });
    await tapMenu(page, 'page:prev');
    await expectMenu(page, { screen: 'worldMap', page: 0, settled: true });

    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect' });
    const locked = (await menuState(page))?.items.find((i) => i.id === 'level:1');
    expect(locked).toMatchObject({ look: 'locked', tappable: false });
    await tapMenu(page, 'level:1');
    // a started level would have replaced the menu, so its back button would no longer exist
    await tapMenu(page, 'back');
    await expectMenu(page, { scene: 'menu', screen: 'worldMap' });
  });

  test('swipes between the world map pages without opening a world', async ({ page }) => {
    await page.goto('/');
    await expectMenu(page, { screen: 'home' });
    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap', page: 0, settled: true });
    const card = (await menuState(page))?.items.find((i) => i.id === 'world:w1');
    if (!card) throw new Error('no w1 card on screen');
    const from = { x: card.x + card.width / 2, y: card.y + card.height / 2 };

    await swipe(page, from, [-150]);
    await expectMenu(page, { screen: 'worldMap', page: 1, settled: true });
    await swipe(page, from, [200]);
    await expectMenu(page, { screen: 'worldMap', page: 0, settled: true });
    await swipe(page, from, [-80, 0]);
    await expectMenu(page, { screen: 'worldMap', page: 0, settled: true });

    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
  });

  test('goes back from the level select to the world map and home with the header button', async ({ page }) => {
    await page.goto('/');
    await expectMenu(page, { screen: 'home' });
    await tapMenu(page, 'play');
    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect' });
    await tapMenu(page, 'back');
    await expectMenu(page, { screen: 'worldMap' });
    await tapMenu(page, 'back');
    await expectMenu(page, { screen: 'home' });
  });

  test('leaves a level with the Back button of the build screen, like Android back', async ({ page }) => {
    await openApp(page);
    await tapButton(page, 'straight');
    await tapButton(page, 'back');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
  });
});

const levels = parseWorld(w1Json).levels;
const earned = (stars: number): { stars: number; bestScore: number; attempts: number } => ({
  stars,
  bestScore: 1,
  attempts: 1,
});

const seedProgress = (
  page: Page,
  stars: Readonly<Record<string, number>>,
  rewards: readonly string[] = [],
): Promise<unknown> => {
  const saved = JSON.stringify({
    schemaVersion: 1,
    levels: Object.fromEntries(Object.entries(stars).map(([id, count]) => [id, earned(count)])),
    rewards,
  });
  return page.addInitScript((value) => {
    const key = 'CapacitorStorage.slidebuilder.progress';
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
  }, saved);
};

const threeStars = (ids: readonly string[]): Record<string, number> => Object.fromEntries(ids.map((id) => [id, 3]));
const FIRST_FIVE = ['w1-l01', 'w1-l02', 'w1-l03', 'w1-l04', 'w1-l05'];

const finishRide = async (page: Page, pieces: readonly ButtonId[]): Promise<void> => {
  for (const id of pieces) await tapButton(page, id);
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing' });
  await tapAnywhere(page);
  await waitForScoreReady(page);
};

const playLevel = async (page: Page, index: number, pieces?: readonly ButtonId[]): Promise<void> => {
  await page.goto('/');
  await openLevel(page, index);
  await expectState(page, { scene: 'ride', screen: 'build', levelId: levels[index]?.id });
  await finishRide(page, pieces ?? levels[index]?.reference ?? []);
};

const expectRewardDialog = (page: Page, id: string): Promise<void> =>
  expect
    .poll(async () => (await debugState(page))?.rewardDialog, { timeout: READY_TIMEOUT_MS })
    .toEqual({ id, active: true });

const answerReward = async (page: Page, id: string, button: 'later' | 'wear' = 'later'): Promise<void> => {
  await expectRewardDialog(page, id);
  await tapButton(page, button);
  await expect.poll(async () => (await debugState(page))?.rewardDialog).toBeUndefined();
};

const worldDialog = async (page: Page): Promise<DebugState['worldDialog']> => (await debugState(page))?.worldDialog;

const expectWorldDialog = (page: Page, id: string): Promise<void> =>
  expect.poll(() => worldDialog(page), { timeout: READY_TIMEOUT_MS }).toEqual({ id, active: true });

const answerWorld = async (page: Page, id: string, button: 'later' | 'go' = 'later'): Promise<void> => {
  await expectWorldDialog(page, id);
  await tapButton(page, button);
  await expect.poll(() => worldDialog(page)).toBeUndefined();
};

const reopenWorldMap = async (page: Page): Promise<void> => {
  await page.reload();
  await expectMenu(page, { scene: 'menu', screen: 'home' });
  await tapMenu(page, 'play');
  await expectMenu(page, { screen: 'worldMap' });
};

const worldCard = async (page: Page, id: string): Promise<MenuDebugState['items'][number] | undefined> => {
  await reopenWorldMap(page);
  return (await menuState(page))?.items.find((item) => item.id === `world:${id}`);
};

test.describe('result windows and rewards', () => {
  test('crossing 16 stars unlocks world 2 and grants no reward on that level', async ({ page }) => {
    await seedProgress(page, threeStars(FIRST_FIVE), ['skin:cap']);
    await playLevel(page, 5);
    expect((await debugState(page))?.rewardDialog).toBeUndefined();
    await answerWorld(page, 'w2');
    expect((await debugState(page))?.screen).toBe('score');

    const card = await worldCard(page, 'w2');
    expect(card).toMatchObject({ look: 'card', tappable: true });
    const { progress } = (await menuState(page)) ?? { progress: undefined };
    expect(progress?.rewards).toEqual(['skin:cap']);
    await tapMenu(page, 'world:w2');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w2' });
  });

  test('the hoodie comes from level 8 and only once', async ({ page }) => {
    await seedProgress(page, threeStars(levels.slice(0, 7).map((level) => level.id)), ['skin:cap']);
    await playLevel(page, 7);
    await answerReward(page, 'hoodie');
    await tapButton(page, 'build');
    await expectState(page, { screen: 'build' });
    await finishRide(page, levels[7]?.reference ?? []);
    expect((await debugState(page))?.rewardDialog).toBeUndefined();
    await reopenWorldMap(page);
    const progress = (await menuState(page))?.progress;
    expect(progress?.rewards).toEqual(['skin:cap', 'skin:hoodie']);
  });

  test('Go opens the unlocked world, not the one after the level that was replayed', async ({ page }) => {
    const park = parseWorld(w2Json).levels;
    const first = Object.fromEntries(levels.map((level) => [level.id, 3]));
    const second = { [park[0]?.id ?? '']: 3, [park[1]?.id ?? '']: 3, [park[2]?.id ?? '']: 1 };
    // 35 stars: winter needs 36
    await seedProgress(page, { ...first, ...second, 'w1-l06': 1 }, ['skin:cap', 'skin:hoodie', 'skin:crown']);
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap' });
    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
    await tapMenu(page, 'level:5');
    await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l06' });
    await finishRide(page, levels[5]?.reference ?? []);
    await answerWorld(page, 'w3', 'go');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w3' });
  });

  test('shows the reward window first and the world window after it', async ({ page }) => {
    await seedProgress(page, Object.fromEntries(levels.slice(0, 7).map((level) => [level.id, 2])), ['skin:cap']);
    await playLevel(page, 7);
    expect(await worldDialog(page)).toBeUndefined();
    await answerReward(page, 'hoodie', 'wear');
    await answerWorld(page, 'w2');
    await expectState(page, { screen: 'score' });
    await tapButton(page, 'build');
    await expectState(page, { screen: 'build' });
  });

  test('keeps the world window up after a quick second tap on Wear it, with the look saved', async ({ page }) => {
    await seedProgress(page, Object.fromEntries(levels.slice(0, 7).map((level) => [level.id, 2])), ['skin:cap']);
    await playLevel(page, 7);
    await expectRewardDialog(page, 'hoodie');
    const wear = (await debugState(page))?.buttons.find((b) => b.id === 'wear');
    if (!wear) throw new Error('no wear button on screen');
    const at = [wear.x + wear.width / 2, wear.y + wear.height / 2] as const;
    await page.touchscreen.tap(...at);
    await page.touchscreen.tap(...at);
    await expectWorldDialog(page, 'w2');
    await expectState(page, { scene: 'ride', screen: 'score' });
    await reopenWorldMap(page);
    expect((await menuState(page))?.progress.look).toEqual({ top: 'hoodie' });
  });

  test('brings back neither window after the app closes on the reward window with a world queued', async ({ page }) => {
    await seedProgress(page, Object.fromEntries(levels.slice(0, 7).map((level) => [level.id, 2])), ['skin:cap']);
    await playLevel(page, 7);
    await expectRewardDialog(page, 'hoodie');
    expect(await worldCard(page, 'w2')).toMatchObject({ look: 'card', tappable: true });
    expect((await menuState(page))?.progress).toMatchObject({ rewards: ['skin:cap', 'skin:hoodie'], look: {} });
    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
    await tapMenu(page, 'level:7');
    await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w1-l08' });
    await finishRide(page, levels[7]?.reference ?? []);
    await page.waitForTimeout(1200);
    expect((await debugState(page))?.rewardDialog).toBeUndefined();
    expect(await worldDialog(page)).toBeUndefined();
  });

  test('does not bring the world window back after the app closes with it open', async ({ page }) => {
    await seedProgress(page, threeStars(FIRST_FIVE), ['skin:cap']);
    await playLevel(page, 5);
    await expectWorldDialog(page, 'w2');
    const card = await worldCard(page, 'w2');
    expect(card).toMatchObject({ look: 'card', tappable: true });
    await tapMenu(page, 'world:w1');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
    await tapMenu(page, 'level:5');
    await expectState(page, { scene: 'ride', screen: 'build' });
    await finishRide(page, levels[5]?.reference ?? []);
    await page.waitForTimeout(1200);
    expect(await worldDialog(page)).toBeUndefined();
  });

  test('stopping at 15 stars shows no window and keeps world 2 locked', async ({ page }) => {
    await seedProgress(page, threeStars(['w1-l01', 'w1-l02', 'w1-l03', 'w1-l04']), ['skin:cap']);
    await playLevel(page, 4);
    expect(await worldDialog(page)).toBeUndefined();

    const card = await worldCard(page, 'w2');
    expect(card).toMatchObject({ look: 'locked', missing: 1 });
  });

  test('a world already open at 16 stars is not announced again', async ({ page }) => {
    await seedProgress(page, { ...threeStars(FIRST_FIVE), 'w1-l06': 1 }, ['skin:cap']);
    await playLevel(page, 5);
    expect(await worldDialog(page)).toBeUndefined();
  });

  test('a zero-star result on a rewarded level shows no window and grants nothing', async ({ page }) => {
    await seedProgress(page, threeStars(['w1-l01', 'w1-l02']));
    await playLevel(page, 2, ['curve-down', 'curve-down', 'curve-down']);
    expect(await worldDialog(page)).toBeUndefined();
    await tapButton(page, 'levels');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
    const progress = (await menuState(page))?.progress;
    expect(progress?.rewards).toEqual([]);
    expect(progress?.levels['w1-l03']?.stars ?? 0).toBe(0);
  });

  test('Levels on a result opens the level select without starting the level under the button', async ({ page }) => {
    await seedProgress(page, threeStars(FIRST_FIVE), ['skin:cap']);
    await playLevel(page, 5);
    await answerWorld(page, 'w2');
    await tapButton(page, 'levels');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
    await page.waitForTimeout(300);
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w1' });
  });

  test('Next after the last level opens the level select of the unlocked next world', async ({ page }) => {
    await seedProgress(page, threeStars(levels.slice(0, 9).map((level) => level.id)), ['skin:cap']);
    await playLevel(page, 9);
    await answerReward(page, 'crown');
    await tapButton(page, 'next');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w2' });
  });

  test('Next after the last level of the park opens the level select of winter', async ({ page }) => {
    const park = parseWorld(w2Json).levels;
    const earlier = [...levels, ...park.slice(0, 9)].map((level) => level.id);
    await seedProgress(page, threeStars(earlier), ['skin:cap', 'skin:hoodie']);
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap', page: 1, settled: true });
    await tapMenu(page, 'page:prev');
    await expectMenu(page, { screen: 'worldMap', page: 0, settled: true });
    await tapMenu(page, 'world:w2');
    await expectMenu(page, { screen: 'levelSelect', worldId: 'w2' });
    await tapMenu(page, 'level:9');
    await expectState(page, { scene: 'ride', screen: 'build', levelId: 'w2-l10' });
    await finishRide(page, park[9]?.reference ?? []);
    await answerReward(page, 'explorer-jacket');
    await tapButton(page, 'next');
    await expectMenu(page, { scene: 'menu', screen: 'levelSelect', worldId: 'w3' });
  });

  test('Next after the last level returns to the world map while the next world is locked', async ({ page }) => {
    await seedProgress(page, Object.fromEntries(levels.slice(0, 9).map((level) => [level.id, 1])), ['skin:cap']);
    await playLevel(page, 9);
    await answerReward(page, 'crown');
    await tapButton(page, 'next');
    await expectMenu(page, { scene: 'menu', screen: 'worldMap' });
  });
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('opens no world window in English for a world already open', async ({ page }) => {
    await seedProgress(page, { ...threeStars(FIRST_FIVE), 'w1-l06': 1 }, ['skin:cap']);
    await playLevel(page, 5);
    expect(await worldDialog(page)).toBeUndefined();
  });
});

test.describe('on a dense screen', () => {
  test.use({ deviceScaleFactor: 2.625 });

  test('draws the canvas in device pixels while layout and touch stay in dp', async ({ page }) => {
    await page.goto('/');
    await expectMenu(page, { scene: 'menu', screen: 'home' });
    const sizes = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas) throw new Error('no canvas');
      const box = canvas.getBoundingClientRect();
      return {
        ratio: window.devicePixelRatio,
        pixels: { width: canvas.width, height: canvas.height },
        shown: { width: box.width, height: box.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });
    expect(sizes.ratio).toBeGreaterThan(1);
    expect(sizes.shown.width).toBeCloseTo(sizes.viewport.width, 0);
    expect(sizes.shown.height).toBeCloseTo(sizes.viewport.height, 0);
    // the canvas is capped at 2 million pixels, so it can sit below the device ratio but never below dp
    expect(sizes.pixels.width).toBeGreaterThan(sizes.viewport.width);
    expect(sizes.pixels.width * sizes.pixels.height).toBeLessThanOrEqual(2_000_000 * 1.01);
    expect(sizes.pixels.width / sizes.viewport.width).toBeCloseTo(sizes.pixels.height / sizes.viewport.height, 1);

    const play = (await menuState(page))?.items.find((i) => i.id === 'play');
    expect(play).toBeDefined();
    expect((play?.x ?? 0) + (play?.width ?? 0)).toBeLessThanOrEqual(sizes.viewport.width);
    await tapMenu(page, 'play');
    await expectMenu(page, { screen: 'worldMap' });
  });
});
