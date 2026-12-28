import { expect, test, type Page } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import { HAIR_COLOURS } from '../src/content/skins';
import { parseWorld } from '../src/core/levels';
import { swipe } from './swipe';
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

const stored = (
  page: Page,
): Promise<{ look: Record<string, string>; levels: Record<string, { stars: number }>; keyUnlocked: string[] }> =>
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

const texts = async (page: Page): Promise<string[]> => (await menu(page)).items.flatMap((i) => i.texts);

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
  await expect.poll(async () => (await menu(page)).items.some((i) => i.id === 'unlock:ok')).toBe(true);
  await tap(page, 'unlock:ok');
  await tap(page, 'tab:top');
  await expect.poll(async () => (await item(page, 'skin:hoodie')).tappable).toBe(true);
  await tap(page, 'skin:explorer-jacket');
  await tap(page, 'unlock:ok');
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

test('opens a locked thing with a key, which gives it up for the rider without wearing it', async ({ page }) => {
  await seed(page, { ...SAVE_1_0_0, levels: {}, rewards: [], packs: ['keys_1'] });
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect((await item(page, 'total')).texts).toEqual(['1']);
  await tap(page, 'skin:cap');
  await expect.poll(async () => (await menu(page)).items.some((i) => i.id === 'unlock:use')).toBe(true);
  const { labels } = await menu(page);
  expect(labels).toHaveLength(3);
  expect(labels[0]).toBe('Czapka z daszkiem');
  expect(labels[1]).toMatch(/^Ukończ poziom Plac\u00a0zabaw\u00a0\d+$/);
  expect(labels[2]).toBe('albo użyj klucza');
  expect(await texts(page)).toEqual(['Później', 'Użyj (masz 1)']);
  await tap(page, 'unlock:use');
  await expect.poll(async () => (await item(page, 'skin:cap')).look).toBe('card');
  expect((await menu(page)).items.some((i) => i.id === 'total')).toBe(false);
  const saved = await stored(page);
  expect(saved.keyUnlocked).toEqual(['skin:cap']);
  expect(saved.look).toEqual({});
  await tap(page, 'skin:explorer-hat');
  expect((await menu(page)).items.some((i) => i.id === 'unlock:use')).toBe(false);
});

test('tells only what a level takes when there is no key, and closes with OK', async ({ page }) => {
  await seed(page, { ...SAVE_1_0_0, levels: {}, rewards: [] });
  await tap(page, 'look');
  expect((await menu(page)).items.some((i) => i.id === 'total')).toBe(false);
  await tap(page, 'skin:cap');
  await expect.poll(async () => (await menu(page)).items.some((i) => i.id === 'unlock:ok')).toBe(true);
  const { labels } = await menu(page);
  expect(labels).toHaveLength(2);
  expect(labels[0]).toBe('Czapka z daszkiem');
  expect(await texts(page)).toEqual(['OK']);
  for (const text of [...labels, ...(await texts(page))]) expect(text).not.toMatch(/klucz|key/i);
  await tap(page, 'unlock:ok');
  await expect.poll(async () => (await menu(page)).items.some((i) => i.id === 'tab:top')).toBe(true);
  expect((await item(page, 'skin:cap')).look).toBe('locked');
  await tap(page, 'skin:crown');
  await expect.poll(async () => (await menu(page)).labels[1]).toMatch(/^Zdobądź 3 gwiazdki na poziomie /);
});

// the game has no more than six things in a slot, so the pages of the look screen need a catalogue the spec plants
const plantCatalogue = async (page: Page, count: number, slot: 'head' | 'hair' = 'head'): Promise<void> => {
  await page.addInitScript(
    ([count, slot, colours]) => {
      (window as unknown as { slideBuilderCatalogue: unknown }).slideBuilderCatalogue = {
        skins: Array.from({ length: count }, (_, i) => ({
          id: `${slot}-${String(i + 1)}`,
          slot,
          free: true,
          name: { pl: `Czapka ${String(i + 1)}`, en: `Hat ${String(i + 1)}` },
        })),
        hairColours: colours,
      };
    },
    [count, slot, HAIR_COLOURS.map((c) => c.id)] as const,
  );
};

const lookPage = async (page: Page): Promise<{ page?: number; pages?: number; settled?: boolean }> => {
  const { page: at, pages, settled } = await menu(page);
  return { page: at, pages, settled };
};

const openLook = async (page: Page, count: number, slot: 'head' | 'hair' = 'head'): Promise<void> => {
  await plantCatalogue(page, count, slot);
  await seed(page, { ...SAVE_1_0_0, levels: {}, rewards: [] });
  await tap(page, 'look');
  await expectScreen(page, 'look');
};

test('turns the pages of the look screen with the arrows and keeps a worn thing from the second page there', async ({
  page,
}) => {
  await openLook(page, 13);
  expect(await lookPage(page)).toEqual({ page: 0, pages: 3, settled: true });
  expect((await menu(page)).items.some((i) => i.id === 'page:prev')).toBe(false);
  expect((await item(page, 'page:next')).look).toBe('round');
  await tap(page, 'page:next');
  await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 3, settled: true });
  expect((await menu(page)).items.some((i) => i.id === 'skin:head-1')).toBe(false);
  await tap(page, 'skin:head-8');
  await expect.poll(async () => (await stored(page)).look).toEqual({ head: 'head-8' });
  expect((await item(page, 'skin:head-8')).look).toBe('worn');
  expect((await lookPage(page)).page).toBe(1);
  await tap(page, 'tab:top');
  await tap(page, 'tab:head');
  await expect.poll(async () => (await lookPage(page)).page).toBe(1);
});

test('swipes the cards of the look screen without wearing one, and not from a tab', async ({ page }) => {
  await openLook(page, 13);
  const card = await item(page, 'skin:head-2');
  const from = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
  await swipe(page, from, [-150]);
  await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 3, settled: true });
  await swipe(page, from, [200]);
  await expect.poll(() => lookPage(page)).toEqual({ page: 0, pages: 3, settled: true });
  expect((await stored(page)).look).toEqual({});
  const tab = await item(page, 'tab:top');
  await swipe(page, { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 }, [-150]);
  expect(await lookPage(page)).toEqual({ page: 0, pages: 3, settled: true });
  expect((await state(page))?.screen).toBe('look');
  expect((await item(page, 'tab:head')).look).toBe('chosen');
});

test('shows no arrows or dots when the things fit one page', async ({ page }) => {
  await openLook(page, 5);
  expect((await lookPage(page)).pages).toBe(1);
  expect((await menu(page)).items.filter((i) => i.id.startsWith('page:'))).toEqual([]);
});

const VIEWPORTS = [
  { name: 'narrow, with the colours on a card', width: 568, height: 320 },
  { name: 'wide, with the colours in a row', width: 844, height: 390 },
] as const;

const SWATCH_MIN = 48;
const COLOUR_IDS = HAIR_COLOURS.map((c) => `colour:${c.id}`);

type Box = Pick<MenuDebugState['items'][number], 'x' | 'y' | 'width' | 'height'>;

const rectOf = ({ x, y, width, height }: Box): Box => ({ x, y, width, height });

const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const swatches = async (page: Page): Promise<Box[]> =>
  Promise.all(COLOUR_IDS.map(async (id) => rectOf(await item(page, id))));

const hairCards = async (page: Page): Promise<string[]> =>
  (await menu(page)).items.filter((i) => i.id.startsWith('skin:')).map((i) => i.id);

const centre = ({ x, y, width, height }: Box): { x: number; y: number } => ({ x: x + width / 2, y: y + height / 2 });

for (const viewport of VIEWPORTS) {
  test.describe(`the hair tab, ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    const openHair = async (page: Page): Promise<void> => {
      await openLook(page, 7, 'hair');
      await tap(page, 'tab:hair');
      await expect.poll(async () => (await item(page, 'tab:hair')).look).toBe('chosen');
    };

    test('turns between the two pages of five and two hairstyles with the arrows and a swipe', async ({ page }) => {
      await openHair(page);
      expect(await lookPage(page)).toEqual({ page: 0, pages: 2, settled: true });
      expect(await hairCards(page)).toEqual(
        ['hair-1', 'hair-2', 'hair-3', 'hair-4', 'hair-5'].map((id) => `skin:${id}`),
      );
      const ids = async (): Promise<string[]> => (await menu(page)).items.map((i) => i.id);
      expect(await ids()).not.toContain('page:prev');
      expect(await ids()).toContain('page:next');

      await tap(page, 'page:next');
      await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      expect(await hairCards(page)).toEqual(['skin:hair-6', 'skin:hair-7']);
      expect(await ids()).toContain('page:prev');
      expect(await ids()).not.toContain('page:next');

      await tap(page, 'page:prev');
      await expect.poll(() => lookPage(page)).toEqual({ page: 0, pages: 2, settled: true });

      const from = centre(await item(page, 'skin:hair-2'));
      await swipe(page, from, [-150]);
      await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      expect(await hairCards(page)).toEqual(['skin:hair-6', 'skin:hair-7']);
      await swipe(page, centre(await item(page, 'skin:hair-6')), [200]);
      await expect.poll(() => lookPage(page)).toEqual({ page: 0, pages: 2, settled: true });
      expect((await stored(page)).look).toEqual({});
    });

    test('wears a hairstyle from the second page and a colour without leaving that page', async ({ page }) => {
      await openHair(page);
      await tap(page, 'page:next');
      await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      await tap(page, 'skin:hair-7');
      await expect.poll(async () => (await stored(page)).look).toEqual({ hair: 'hair-7' });
      expect((await item(page, 'skin:hair-7')).look).toBe('worn');
      expect((await item(page, 'skin:hair-6')).look).toBe('card');
      expect((await lookPage(page)).page).toBe(1);

      await tap(page, 'colour:red');
      await expect.poll(async () => (await stored(page)).look).toEqual({ hair: 'hair-7', hairColor: 'red' });
      expect(await lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      expect((await item(page, 'skin:hair-7')).look).toBe('worn');
    });

    test('keeps the four colours where they are on every page, after wearing and after a colour change', async ({
      page,
    }) => {
      await openHair(page);
      expect(COLOUR_IDS).toHaveLength(4);
      expect((await menu(page)).items.some((i) => i.id === 'colours')).toBe(viewport.width < 700);
      const first = await swatches(page);
      for (const box of first) {
        expect(box.width).toBeGreaterThanOrEqual(SWATCH_MIN);
        expect(box.height).toBeGreaterThanOrEqual(SWATCH_MIN);
      }
      for (const [i, a] of first.entries()) {
        for (const b of first.slice(i + 1)) expect(overlap(a, b)).toBe(false);
      }
      const checkCards = async (): Promise<void> => {
        const cards = (await menu(page)).items.filter((i) => i.id.startsWith('skin:'));
        expect(cards.length).toBeGreaterThan(0);
        for (const card of cards) {
          for (const box of first) expect(overlap(card, box)).toBe(false);
        }
      };
      await checkCards();

      await tap(page, 'page:next');
      await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      expect(await swatches(page)).toEqual(first);
      await checkCards();

      await tap(page, 'skin:hair-6');
      await expect.poll(async () => (await item(page, 'skin:hair-6')).look).toBe('worn');
      expect(await swatches(page)).toEqual(first);

      await tap(page, 'colour:blond');
      await expect.poll(async () => (await stored(page)).look.hairColor).toBe('blond');
      expect(await swatches(page)).toEqual(first);

      await tap(page, 'page:prev');
      await expect.poll(() => lookPage(page)).toEqual({ page: 0, pages: 2, settled: true });
      expect(await swatches(page)).toEqual(first);
      await checkCards();
    });

    test('does not turn the page, or choose a colour, when a swipe starts on the colours', async ({ page }) => {
      await openHair(page);
      const target = await item(page, 'colour:red');
      await swipe(page, centre(target), [-150]);
      expect(await lookPage(page)).toEqual({ page: 0, pages: 2, settled: true });
      expect((await stored(page)).look).toEqual({});

      await tap(page, 'page:next');
      await expect.poll(() => lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      await swipe(page, centre(await item(page, 'colour:red')), [200]);
      expect(await lookPage(page)).toEqual({ page: 1, pages: 2, settled: true });
      expect((await stored(page)).look).toEqual({});
    });
  });
}
