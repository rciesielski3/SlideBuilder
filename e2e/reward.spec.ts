import { expect, test, type Page } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import { parseWorld } from '../src/core/levels';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

const PROGRESS_KEY = 'CapacitorStorage.slidebuilder.progress';
const CAP_LEVEL = 2;
const reference = parseWorld(w1Json).levels[CAP_LEVEL]?.reference ?? [];
const TIMEOUT_MS = 20_000;
const FIRST_TWO = Object.fromEntries(['w1-l01', 'w1-l02'].map((id) => [id, { stars: 3, bestScore: 500, attempts: 1 }]));

interface Stored {
  look: Record<string, string>;
  rewards: string[];
  levels: Record<string, { stars: number }>;
}

const state = (page: Page): Promise<DebugState | MenuDebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder);

const ride = async (page: Page): Promise<DebugState> => {
  const current = await state(page);
  if (!current || !('buttons' in current)) throw new Error('not in a level');
  return current;
};

const menu = async (page: Page): Promise<MenuDebugState> => {
  const current = await state(page);
  if (!current || !('items' in current)) throw new Error('not in the menu');
  return current;
};

const expectScreen = (page: Page, screen: string): Promise<void> =>
  expect.poll(async () => (await state(page))?.screen, { timeout: TIMEOUT_MS }).toBe(screen);

const tap = async (page: Page, id: string): Promise<void> => {
  const current = await state(page);
  const targets = current && 'items' in current ? current.items : (current?.buttons ?? []);
  const target = targets.find((item) => item.id === id);
  if (!target) throw new Error(`no ${id} on screen`);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
};

const stored = (page: Page): Promise<Stored> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as never, PROGRESS_KEY);

const stars = ({ levels }: Stored): number => Object.values(levels).reduce((sum, level) => sum + level.stars, 0);

const seed = async (page: Page, rewards: readonly string[]): Promise<void> => {
  await page.goto('/');
  await page.evaluate(
    ([k, v]) => {
      localStorage.setItem(k, v);
    },
    [
      PROGRESS_KEY,
      JSON.stringify({ schemaVersion: 2, levels: FIRST_TWO, rewards, look: {}, keyUnlocked: [], packs: [] }),
    ] as const,
  );
  await page.reload();
  await expectScreen(page, 'home');
};

const ridden = async (page: Page): Promise<void> => {
  await tap(page, 'play');
  await tap(page, 'world:w1');
  await expectScreen(page, 'levelSelect');
  await tap(page, `level:${String(CAP_LEVEL)}`);
  await expectScreen(page, 'build');
  for (const id of reference) await tap(page, id satisfies ButtonId);
  await tap(page, 'ride');
  await expectScreen(page, 'playing');
  await page.touchscreen.tap(400, 120);
  await expectScreen(page, 'score');
};

// the main action goes last and depends on how the ride ended, so only the set is checked
const resultButtons = async (page: Page): Promise<string[]> => (await ride(page)).buttons.map((b) => b.id).sort();

const dialog = async (page: Page): Promise<DebugState['rewardDialog']> => (await ride(page)).rewardDialog;

const expectActiveDialog = (page: Page): Promise<void> =>
  expect.poll(() => dialog(page), { timeout: TIMEOUT_MS }).toEqual({ id: 'cap', active: true });

const lookItem = async (page: Page, id: string): Promise<MenuDebugState['items'][number] | undefined> =>
  (await menu(page)).items.find((i) => i.id === id);

test.use({ viewport: { width: 640, height: 360 } });

test('opens the window once the result is ready, takes no tap until its buttons are live and ignores the backdrop', async ({
  page,
}) => {
  await seed(page, []);
  await ridden(page);
  await expect.poll(() => dialog(page), { timeout: TIMEOUT_MS }).toMatchObject({ id: 'cap' });
  expect((await ride(page)).screen).toBe('score');
  await expectActiveDialog(page);
  expect((await ride(page)).buttons.map((b) => b.id)).toEqual(['later', 'wear']);
  await page.touchscreen.tap(4, 4);
  await page.touchscreen.tap(636, 356);
  expect(await dialog(page)).toEqual({ id: 'cap', active: true });
  expect((await stored(page)).look).toEqual({});
});

test('wears the thing on Wear it, with the stars of the ride, and keeps it after a restart', async ({ page }) => {
  await seed(page, []);
  await ridden(page);
  await expectActiveDialog(page);
  await tap(page, 'wear');
  await expect.poll(() => dialog(page)).toBeUndefined();
  await expect.poll(async () => (await stored(page)).look).toEqual({ head: 'cap' });
  const saved = await stored(page);
  expect(saved.rewards).toEqual(['skin:cap']);
  expect(stars(saved)).toBe(9);
  expect(await resultButtons(page)).toEqual(['build', 'levels', 'next']);

  await page.reload();
  await expectScreen(page, 'home');
  expect(await stored(page)).toMatchObject({ look: { head: 'cap' }, rewards: ['skin:cap'] });
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await lookItem(page, 'skin:cap'))?.look).toBe('worn');
});

test('leaves the look alone on Later and gives the result its buttons back', async ({ page }) => {
  await seed(page, []);
  await ridden(page);
  await expectActiveDialog(page);
  await tap(page, 'later');
  await expect.poll(() => dialog(page)).toBeUndefined();
  expect((await stored(page)).look).toEqual({});
  expect(await resultButtons(page)).toEqual(['build', 'levels', 'next']);
  await tap(page, 'levels');
  await expectScreen(page, 'levelSelect');
});

test('does not bring the window back after the app closes with it open, and the thing waits in the Look screen', async ({
  page,
}) => {
  await seed(page, []);
  await ridden(page);
  await expectActiveDialog(page);
  await expect.poll(async () => (await stored(page)).rewards).toEqual(['skin:cap']);
  await page.reload();
  await expectScreen(page, 'home');
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await lookItem(page, 'skin:cap'))?.look).toBe('card');
  expect((await stored(page)).look).toEqual({});
});

test('opens no window for a reward a save from 1.0.0 already holds', async ({ page }) => {
  await seed(page, ['skin:cap']);
  await ridden(page);
  await expect.poll(async () => (await ride(page)).scoreReady, { timeout: TIMEOUT_MS }).toBe(true);
  await page.waitForTimeout(1200);
  expect(await dialog(page)).toBeUndefined();
  expect(await resultButtons(page)).toEqual(['build', 'levels', 'next']);
});
