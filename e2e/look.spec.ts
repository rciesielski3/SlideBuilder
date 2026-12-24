import { expect, test, type Page } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import { parseWorld } from '../src/core/levels';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

const PROGRESS_KEY = 'CapacitorStorage.slidebuilder.progress';
const reference = parseWorld(w1Json).levels[0]?.reference ?? [];
// the save as 1.0.0 writes it: 60 stars, rewards earned, no look
const SAVE_1_0_0 = {
  schemaVersion: 2,
  levels: Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [
      `w${String(i < 10 ? 1 : 2)}-l${String((i % 10) + 1).padStart(2, '0')}`,
      { stars: 3, bestScore: 500, attempts: 3 },
    ]),
  ),
  rewards: ['skin:cap', 'skin:hoodie', 'skin:ponytail', 'skin:crown'],
  look: {},
  keyUnlocked: [],
  packs: [],
};

const state = (page: Page): Promise<DebugState | MenuDebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder);

const menu = async (page: Page): Promise<MenuDebugState> => {
  const current = await state(page);
  if (!current || !('items' in current)) throw new Error('not in the menu');
  return current;
};

const expectScreen = (page: Page, screen: string): Promise<void> =>
  expect.poll(async () => (await state(page))?.screen).toBe(screen);

const tap = async (page: Page, id: string): Promise<void> => {
  const current = await state(page);
  const targets = current && 'items' in current ? current.items : (current?.buttons ?? []);
  const target = targets.find((item) => item.id === id);
  if (!target) throw new Error(`no ${id} on screen`);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
};

const stored = (page: Page): Promise<{ look: Record<string, string>; levels: Record<string, { stars: number }> }> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as never, PROGRESS_KEY);

const seed = async (page: Page, progress: unknown): Promise<void> => {
  await page.goto('/');
  await page.evaluate(
    ([k, v]) => {
      localStorage.setItem(k, v);
    },
    [PROGRESS_KEY, JSON.stringify(progress)] as const,
  );
  await page.reload();
  await expectScreen(page, 'home');
};

const item = async (page: Page, id: string): Promise<MenuDebugState['items'][number]> => {
  const found = (await menu(page)).items.find((i) => i.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

const stars = (levels: Record<string, { stars: number }>): number =>
  Object.values(levels).reduce((sum, level) => sum + level.stars, 0);

test.use({ viewport: { width: 640, height: 360 } });

test('wears a thing at once, saves it, and keeps it after a ride and a restart with the stars unchanged', async ({
  page,
}) => {
  await seed(page, { ...SAVE_1_0_0, levels: {}, rewards: ['skin:cap'] });
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await item(page, 'skin:helmet')).look).toBe('worn');
  expect((await item(page, 'skin:cap')).look).toBe('card');
  await tap(page, 'skin:cap');
  await expect.poll(async () => (await item(page, 'skin:cap')).look).toBe('worn');
  expect((await item(page, 'skin:helmet')).look).toBe('card');
  expect((await stored(page)).look).toEqual({ head: 'cap' });

  await tap(page, 'back');
  await expectScreen(page, 'home');
  await tap(page, 'play');
  await expectScreen(page, 'worldMap');
  await tap(page, 'world:w1');
  await expectScreen(page, 'levelSelect');
  await tap(page, 'level:0');
  await expectScreen(page, 'build');
  for (const id of reference) await tap(page, id);
  await tap(page, 'ride');
  await expect.poll(async () => (await state(page))?.screen, { timeout: 20_000 }).toBe('playing');
  await page.touchscreen.tap(400, 120);
  await expect.poll(async () => (await state(page))?.screen, { timeout: 20_000 }).toBe('score');
  await expect
    .poll(async () => ((await state(page)) as DebugState | undefined)?.scoreReady, { timeout: 20_000 })
    .toBe(true);
  const rode = await stored(page);
  expect(rode.look).toEqual({ head: 'cap' });
  expect(stars(rode.levels)).toBe(3);

  await page.reload();
  await expectScreen(page, 'home');
  const restarted = await stored(page);
  expect(restarted.look).toEqual({ head: 'cap' });
  expect(stars(restarted.levels)).toBe(3);
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await item(page, 'skin:cap')).look).toBe('worn');
});

test('leaves a save from 1.0.0 with its stars and rewards, and a locked thing cannot be worn', async ({ page }) => {
  await seed(page, SAVE_1_0_0);
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await item(page, 'skin:cap')).tappable).toBe(true);
  expect((await item(page, 'skin:explorer-hat')).look).toBe('locked');
  await tap(page, 'skin:explorer-hat');
  await tap(page, 'tab:top');
  await expect.poll(async () => (await item(page, 'skin:hoodie')).tappable).toBe(true);
  expect((await item(page, 'skin:explorer-jacket')).tappable).toBe(false);
  await tap(page, 'skin:explorer-jacket');
  await tap(page, 'skin:hoodie');
  await expect.poll(async () => (await stored(page)).look).toEqual({ top: 'hoodie' });
  const saved = await stored(page);
  expect(stars(saved.levels)).toBe(60);
  expect(Object.keys(saved.levels)).toHaveLength(20);
});

test('chooses a hair colour, turns the colours off for a bald rider and goes back to home', async ({ page }) => {
  await seed(page, { ...SAVE_1_0_0, rewards: ['skin:bald', 'skin:ponytail'] });
  await tap(page, 'look');
  await tap(page, 'tab:hair');
  await expect.poll(async () => (await item(page, 'colour:red')).tappable).toBe(true);
  await tap(page, 'colour:red');
  await expect.poll(async () => (await stored(page)).look).toEqual({ hairColor: 'red' });
  await tap(page, 'skin:bald');
  await expect.poll(async () => (await item(page, 'colour:blond')).tappable).toBe(false);
  await tap(page, 'colour:blond');
  expect((await stored(page)).look).toEqual({ hairColor: 'red', hair: 'bald' });
  await tap(page, 'back');
  await expectScreen(page, 'home');
});
