import { expect, test, type Page } from '@playwright/test';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

const THIS_YEAR = new Date().getFullYear();
const ADULT = String(THIS_YEAR - 30);
const CHILD = String(THIS_YEAR - 8);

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
  const target = (await menu(page)).items.find((item) => item.id === id);
  if (!target) throw new Error(`no ${id} on screen`);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
};

const enterYear = async (page: Page, year: string): Promise<void> => {
  for (const digit of year) {
    await tap(page, `key:${digit}`);
    await page.waitForTimeout(50);
  }
};

const toGate = async (page: Page): Promise<void> => {
  await page.goto('/');
  await expectScreen(page, 'home');
  await tap(page, 'settings');
  await expectScreen(page, 'settings');
  await tap(page, 'adults');
  await expectScreen(page, 'gate');
};

const storedValues = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));

test.use({ viewport: { width: 640, height: 360 } });

test('lets a grown-up through the gate to the area, and Back leaves it for the settings', async ({ page }) => {
  await toGate(page);
  await enterYear(page, ADULT);
  await tap(page, 'key:ok');
  await expectScreen(page, 'adults');
  const ids = (await menu(page)).items.map((item) => item.id);
  expect(ids).toEqual(expect.arrayContaining(['contact', 'privacy']));
  expect((await menu(page)).items.flatMap((item) => item.texts)).toEqual(
    expect.arrayContaining(['rciesielski.dev/contact', 'rciesielski.dev/privacy-policy']),
  );
  await tap(page, 'back');
  await expectScreen(page, 'settings');
  await tap(page, 'adults');
  await expectScreen(page, 'gate');
  expect((await menu(page)).items.filter((item) => item.id.startsWith('year:')).flatMap((i) => i.texts)).toEqual([]);
});

test('shuts the window without a word when the year is a child’s, and stores no year', async ({ page }) => {
  await toGate(page);
  const before = await storedValues(page);
  await enterYear(page, CHILD);
  await tap(page, 'key:ok');
  await expectScreen(page, 'settings');
  expect((await menu(page)).labels.join(' ')).not.toMatch(/rok|year|błęd|wrong/i);
  expect(await storedValues(page)).toBe(before);
  expect(await storedValues(page)).not.toContain(CHILD);
});

test('keeps OK shut until four digits, erases a digit and closes with the cross', async ({ page }) => {
  await toGate(page);
  await enterYear(page, '19');
  expect((await menu(page)).items.find((item) => item.id === 'key:ok')?.tappable).toBe(false);
  await tap(page, 'key:erase');
  await expect
    .poll(async () => (await menu(page)).items.filter((i) => i.id.startsWith('year:')).flatMap((i) => i.texts))
    .toEqual(['1']);
  await tap(page, 'close');
  await expectScreen(page, 'settings');
});

for (const [id, url] of [
  ['contact', 'https://rciesielski.dev/contact?app=slide-builder'],
  ['privacy', 'https://rciesielski.dev/privacy-policy/'],
] as const) {
  test(`opens the ${id} address in a new tab and leaves the game where it was`, async ({ page, context }) => {
    await context.route('https://rciesielski.dev/**', (route) =>
      route.fulfill({ body: 'ok', contentType: 'text/html' }),
    );
    await toGate(page);
    await enterYear(page, ADULT);
    await tap(page, 'key:ok');
    await expectScreen(page, 'adults');
    const opened = context.waitForEvent('page');
    await tap(page, id);
    const tab = await opened;
    await tab.waitForURL(url);
    await expectScreen(page, 'adults');
  });
}
