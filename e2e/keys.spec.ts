import { expect, test, type Page } from '@playwright/test';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';
import { installFakePlay, playCalls, PRICES, setPlay, type FakePlay } from './fakePlay';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

const PROGRESS_KEY = 'CapacitorStorage.slidebuilder.progress';
const THIS_YEAR = new Date().getFullYear();
const ADULT = String(THIS_YEAR - 30);
const MONEY = /\d[.,]\d{2}|zł|€|\$|CHF|₹/;
const SAVE = {
  schemaVersion: 2,
  levels: {},
  rewards: [],
  look: {},
  keyUnlocked: [] as string[],
  packs: [] as string[],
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

const item = async (page: Page, id: string): Promise<MenuDebugState['items'][number]> => {
  const found = (await menu(page)).items.find((i) => i.id === id);
  if (!found) throw new Error(`no ${id} on screen`);
  return found;
};

const tap = async (page: Page, id: string): Promise<void> => {
  const target = await item(page, id);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
};

const allTexts = async (page: Page): Promise<string[]> => {
  const current = await menu(page);
  return [...current.labels, ...current.items.flatMap((i) => i.texts)];
};

const stored = (page: Page): Promise<{ packs: string[]; keyUnlocked: string[] }> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as never, PROGRESS_KEY);

const start = async (page: Page, play: Partial<FakePlay> = {}, save?: typeof SAVE): Promise<void> => {
  await installFakePlay(page, play);
  await page.goto('/');
  if (save) {
    await page.evaluate(
      ([k, v]) => {
        localStorage.setItem(k, v);
      },
      [PROGRESS_KEY, JSON.stringify(save)] as const,
    );
    await page.reload();
  }
  await expectScreen(page, 'home');
};

const intoArea = async (page: Page): Promise<void> => {
  await tap(page, 'settings');
  await tap(page, 'adults');
  await expectScreen(page, 'gate');
  for (const digit of ADULT) {
    await tap(page, `key:${digit}`);
    await page.waitForTimeout(50);
  }
  await tap(page, 'key:ok');
  await expectScreen(page, 'adults');
};

const intoKeys = async (page: Page): Promise<void> => {
  await intoArea(page);
  await tap(page, 'keys');
  await expectScreen(page, 'keys');
};

const pricesShown = (page: Page): Promise<void> =>
  expect.poll(async () => (await allTexts(page)).includes(PRICES.keys_all)).toBe(true);
const counter = async (page: Page): Promise<string | undefined> => (await item(page, 'total')).texts[0];

test.use({ viewport: { width: 640, height: 360 } });

test('buys a key in the grown-ups area and spends it on a thing in the look screen', async ({ page }) => {
  await start(page);
  expect(await playCalls(page)).toEqual(['sync']);
  await intoArea(page);
  expect(await playCalls(page)).toEqual(['sync']);
  await tap(page, 'keys');
  await expectScreen(page, 'keys');
  await pricesShown(page);
  expect(await playCalls(page)).toEqual(['sync', 'prices']);
  const texts = await allTexts(page);
  expect(texts).toEqual(expect.arrayContaining(['Klucze', '1 klucz', '3 klucze', 'Wszystkie rzeczy*', PRICES.keys_3]));
  expect(texts).toContain('Do odblokowania zostało: 6');
  expect(await counter(page)).toBe('0');

  await tap(page, 'buy:keys_1');
  await expect.poll(async () => counter(page)).toBe('1');
  expect((await item(page, 'buy:keys_1')).texts).toEqual(['Kupione']);
  expect((await stored(page)).packs).toEqual(['keys_1']);

  await tap(page, 'back');
  await expectScreen(page, 'adults');
  await tap(page, 'back');
  await tap(page, 'back');
  await expectScreen(page, 'home');
  expect((await allTexts(page)).join(' ')).not.toMatch(MONEY);
  await tap(page, 'settings');
  expect((await allTexts(page)).join(' ')).not.toMatch(MONEY);
  await tap(page, 'back');
  await tap(page, 'look');
  await expectScreen(page, 'look');
  expect(await counter(page)).toBe('1');
  await tap(page, 'skin:cap');
  await tap(page, 'unlock:use');
  await expect.poll(async () => (await item(page, 'skin:cap')).look).toBe('card');
  expect((await menu(page)).items.some((i) => i.id === 'total')).toBe(false);
  expect((await stored(page)).keyUnlocked).toEqual(['skin:cap']);
  expect((await allTexts(page)).join(' ')).not.toMatch(MONEY);
});

test('goes back from the keys screen to the grown-ups area and the settings', async ({ page }) => {
  await start(page);
  await intoKeys(page);
  await tap(page, 'back');
  await expectScreen(page, 'adults');
  await tap(page, 'back');
  await expectScreen(page, 'settings');
});

test('takes a refund away at the second empty answer and blocks the packs whose keys were already used', async ({
  page,
}) => {
  await start(page, { owned: [] }, { ...SAVE, packs: ['keys_1'], keyUnlocked: ['skin:cap'] });
  await intoKeys(page);
  await pricesShown(page);
  expect((await stored(page)).packs).toEqual(['keys_1']);
  await tap(page, 'restore');
  await expect.poll(async () => (await stored(page)).packs).toEqual([]);
  await expect.poll(async () => (await item(page, 'restore')).tappable).toBe(true);
  const texts = await allTexts(page);
  expect(texts.filter((text) => text === 'Niedostępne po zwrocie: klucze zostały już użyte.')).toHaveLength(2);
  expect((await menu(page)).items.some((i) => i.id === 'buy:keys_1')).toBe(false);
  expect((await item(page, 'buy:keys_all')).tappable).toBe(true);
  expect(await counter(page)).toBe('0');
});

test('says the prices are unavailable offline, keeps Restore usable and loads them on a retry', async ({ page }) => {
  await start(page, { prices: null });
  await intoKeys(page);
  await expect.poll(async () => (await allTexts(page)).includes('Ceny są niedostępne. Sprawdź połączenie.')).toBe(true);
  expect((await item(page, 'buy:keys_1')).tappable).toBe(false);
  expect((await item(page, 'restore')).tappable).toBe(true);
  await setPlay(page, { prices: PRICES });
  await tap(page, 'retry');
  await pricesShown(page);
  expect((await menu(page)).items.some((i) => i.id === 'retry')).toBe(false);
  expect((await item(page, 'buy:keys_1')).tappable).toBe(true);
  expect((await playCalls(page)).filter((call) => call === 'prices')).toHaveLength(2);
});

test('waits for a payment that is pending and takes the pack when it is confirmed', async ({ page }) => {
  await start(page, { nextBuy: { status: 'pending' } });
  await intoKeys(page);
  await pricesShown(page);
  await tap(page, 'buy:keys_3');
  await expect
    .poll(async () => (await allTexts(page)).some((text) => text.startsWith('Płatność czeka na potwierdzenie.')))
    .toBe(true);
  expect(await counter(page)).toBe('0');
  expect((await item(page, 'buy:keys_3')).tappable).toBe(true);
  expect(await playCalls(page)).toEqual(['sync', 'prices', 'buy:keys_3', 'sync']);
  await setPlay(page, { owned: ['keys_3'] });
  await tap(page, 'restore');
  await expect.poll(async () => counter(page)).toBe('3');
  expect(await allTexts(page)).toContain('Zakupy przywrócone.');
});

test('says nothing when the player cancels the purchase', async ({ page }) => {
  await start(page, { nextBuy: { status: 'cancelled' } });
  await intoKeys(page);
  await pricesShown(page);
  await tap(page, 'buy:keys_1');
  await expect.poll(async () => (await playCalls(page)).includes('buy:keys_1')).toBe(true);
  await expect.poll(async () => (await item(page, 'buy:keys_1')).tappable).toBe(true);
  const texts = (await allTexts(page)).join(' ');
  expect(texts).not.toMatch(/Płatność|Nie można|Coś poszło/);
  expect(await counter(page)).toBe('0');
  expect(await stored(page)).toBeNull();
});

test('tells that Google Play cannot be reached when a purchase has no connection', async ({ page }) => {
  await start(page, { nextBuy: { status: 'unavailable' } });
  await intoKeys(page);
  await pricesShown(page);
  await tap(page, 'buy:keys_1');
  await expect.poll(async () => (await allTexts(page)).includes('Nie można połączyć się z Google Play.')).toBe(true);
  expect(await counter(page)).toBe('0');
});

test('starts one purchase however often the button is tapped and shuts every button meanwhile', async ({ page }) => {
  await start(page, { holdBuy: true });
  await intoKeys(page);
  await pricesShown(page);
  await tap(page, 'buy:keys_1');
  await expect.poll(async () => (await item(page, 'restore')).tappable).toBe(false);
  for (const id of ['buy:keys_1', 'buy:keys_3', 'buy:keys_all']) expect((await item(page, id)).tappable).toBe(false);
  await page.touchscreen.tap(...(await centreOf(page, 'buy:keys_1')));
  await page.touchscreen.tap(...(await centreOf(page, 'restore')));
  expect((await playCalls(page)).filter((call) => call.startsWith('buy'))).toEqual(['buy:keys_1']);
  await setPlay(page, { holdBuy: false });
  await expect.poll(async () => counter(page)).toBe('1');
  expect((await item(page, 'restore')).tappable).toBe(true);
});

const centreOf = async (page: Page, id: string): Promise<[number, number]> => {
  const target = await item(page, id);
  return [target.x + target.width / 2, target.y + target.height / 2];
};

test('restores found purchases, says none were found only after an answer, and reports no connection', async ({
  page,
}) => {
  await start(page);
  await intoKeys(page);
  await pricesShown(page);
  await tap(page, 'restore');
  await expect.poll(async () => (await allTexts(page)).includes('Nie znaleziono zakupów.')).toBe(true);

  await setPlay(page, { owned: ['keys_3'] });
  await tap(page, 'restore');
  await expect.poll(async () => (await allTexts(page)).includes('Zakupy przywrócone.')).toBe(true);
  expect(await counter(page)).toBe('3');
  expect((await stored(page)).packs).toEqual(['keys_3']);

  await setPlay(page, { syncUnavailable: true });
  await tap(page, 'restore');
  await expect.poll(async () => (await allTexts(page)).includes('Nie można połączyć się z Google Play.')).toBe(true);
  expect(await allTexts(page)).not.toContain('Nie znaleziono zakupów.');
  expect((await stored(page)).packs).toEqual(['keys_3']);
});

test('works without any Google Play: no prices, nothing to buy, restore reports no connection', async ({ page }) => {
  await page.goto('/');
  await expectScreen(page, 'home');
  await intoKeys(page);
  await expect.poll(async () => (await allTexts(page)).includes('Ceny są niedostępne. Sprawdź połączenie.')).toBe(true);
  await tap(page, 'restore');
  await expect.poll(async () => (await allTexts(page)).includes('Nie można połączyć się z Google Play.')).toBe(true);
  expect((await allTexts(page)).join(' ')).not.toMatch(MONEY);
});

test('shows the keys screen in English', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('CapacitorStorage.slidebuilder.settings', JSON.stringify({ locale: 'en' }));
  });
  await start(page);
  await intoKeys(page);
  await pricesShown(page);
  expect(await allTexts(page)).toEqual(
    expect.arrayContaining(['Keys', '1 key unlocks any 1 item.', 'Items left to unlock: 6', 'Restore purchases']),
  );
});
