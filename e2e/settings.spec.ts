import { expect, test, type Page } from '@playwright/test';
import pkg from '../package.json' with { type: 'json' };
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

const PROGRESS_KEY = 'CapacitorStorage.slidebuilder.progress';
const SETTINGS_KEY = 'CapacitorStorage.slidebuilder.settings';
const PLAYED = {
  schemaVersion: 2,
  levels: {
    'w1-l01': { stars: 3, bestScore: 480, attempts: 4 },
    'w1-l02': { stars: 1, bestScore: 200, attempts: 2 },
  },
  rewards: ['skin:cap'],
  look: {},
  keyUnlocked: ['skin:hoodie'],
  packs: ['keys_1'],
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

const texts = async (page: Page): Promise<string[]> => (await menu(page)).items.flatMap((item) => item.texts);

const stored = (page: Page, key: string): Promise<unknown> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, key);

const open = async (page: Page, ...path: readonly (readonly [id: string, screen: string])[]): Promise<void> => {
  await expectScreen(page, 'home');
  for (const [id, screen] of path) {
    await tap(page, id);
    await expectScreen(page, screen);
  }
};

const seed = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [PROGRESS_KEY, JSON.stringify(PLAYED)] as const,
  );
  await page.reload();
};

// Input.synthesizeScrollGesture sends no touchmove on headless Chromium for Linux, so the drag is spelled out
const dragUp = async (page: Page, x: number, y: number): Promise<void> => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y + 60 }] });
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(16);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 60 - step * 10 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
};

test.use({ viewport: { width: 640, height: 360 } });

test('switches the language at once, without a reload, and keeps it after a restart', async ({ page }) => {
  await page.goto('/');
  await open(page, ['settings', 'settings']);
  expect(await texts(page)).toContain('Ustawienia');
  expect(await stored(page, SETTINGS_KEY)).toBeNull();
  await page.evaluate(() => {
    document.title = 'same page';
  });
  await tap(page, 'language:1');
  await expect.poll(() => texts(page)).toContain('Settings');
  await expect(page).toHaveTitle('same page');
  await page.reload();
  await expectScreen(page, 'home');
  expect(await texts(page)).toContain('Play');
});

test('keeps the sound and vibration switches apart, across a language change and a restart', async ({ page }) => {
  await page.goto('/');
  await open(page, ['settings', 'settings']);
  expect((await menu(page)).settings).toEqual({ sound: true, vibration: true });
  await tap(page, 'sound');
  await expect.poll(async () => (await menu(page)).settings).toEqual({ sound: false, vibration: true });
  await expectScreen(page, 'settings');
  await expect.poll(() => stored(page, SETTINGS_KEY)).toMatchObject({ sound: false });

  await page.reload();
  await open(page, ['settings', 'settings']);
  expect((await menu(page)).settings).toEqual({ sound: false, vibration: true });

  await tap(page, 'vibration');
  await expect.poll(async () => (await menu(page)).settings).toEqual({ sound: false, vibration: false });
  await tap(page, 'language:1');
  await expect.poll(() => texts(page)).toContain('Sounds');
  expect((await menu(page)).settings).toEqual({ sound: false, vibration: false });

  await page.reload();
  await open(page, ['settings', 'settings']);
  expect((await menu(page)).settings).toEqual({ sound: false, vibration: false });
  expect(await stored(page, SETTINGS_KEY)).toEqual({ locale: 'en', sound: false, vibration: false });
});

test('starts with both switches on when the stored settings are corrupt, and the first flip repairs the record', async ({
  page,
}) => {
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [SETTINGS_KEY, '{broken'] as const,
  );
  await page.goto('/');
  await open(page, ['settings', 'settings']);
  expect((await menu(page)).settings).toEqual({ sound: true, vibration: true });
  await tap(page, 'vibration');
  await expect.poll(() => stored(page, SETTINGS_KEY)).toEqual({ vibration: false });
  expect((await menu(page)).settings).toEqual({ sound: true, vibration: false });
});

test('asks before a reset; Keep it changes nothing', async ({ page }) => {
  await seed(page);
  await open(page, ['settings', 'settings']);
  await tap(page, 'reset');
  await expect.poll(async () => (await menu(page)).items.map((i) => i.id)).toEqual(['reset:confirm', 'reset:cancel']);
  await tap(page, 'reset:cancel');
  await expect.poll(async () => (await menu(page)).items.map((i) => i.id)).toContain('reset');
  expect(await stored(page, PROGRESS_KEY)).toEqual(PLAYED);
  expect((await menu(page)).progress).toEqual(PLAYED);
});

test('a reset clears the progress for good and keeps the purchases and the language', async ({ page }) => {
  await seed(page);
  await open(page, ['settings', 'settings']);
  await tap(page, 'language:1');
  await tap(page, 'reset');
  await expect.poll(async () => (await menu(page)).items.map((i) => i.id)).toContain('reset:confirm');
  await tap(page, 'reset:confirm');
  const cleared = { ...PLAYED, levels: {}, rewards: [] };
  await expect.poll(() => stored(page, PROGRESS_KEY)).toEqual(cleared);

  await expect.poll(async () => (await menu(page)).items.map((i) => i.id)).toContain('reset');
  await tap(page, 'reset');
  await page.waitForTimeout(300);
  expect((await menu(page)).items.map((i) => i.id)).not.toContain('reset:confirm');
  await tap(page, 'back');
  await open(page, ['play', 'worldMap'], ['world:w1', 'levelSelect'], ['level:0', 'build']);
  await tap(page, 'straight');
  await tap(page, 'ride');
  await expect.poll(async () => (await state(page))?.screen, { timeout: 15_000 }).toBe('score');
  await expect.poll(async () => Object.keys((await state(page))?.progress.levels ?? {})).toEqual(['w1-l01']);

  await page.reload();
  await expectScreen(page, 'home');
  const { progress } = await menu(page);
  expect(Object.keys(progress.levels)).toEqual(['w1-l01']);
  expect(progress.levels['w1-l01']?.attempts).toBe(1);
  expect(progress.packs).toEqual(PLAYED.packs);
  expect(progress.keyUnlocked).toEqual(PLAYED.keyUnlocked);
  expect(await texts(page)).toContain('Play');
});

test('shows the version of the build in the settings and on the about screen', async ({ page }) => {
  await page.goto('/');
  await open(page, ['settings', 'settings']);
  const { labels } = await menu(page);
  expect(labels).toContain(`Wersja ${pkg.version}`);
  await tap(page, 'about');
  await expectScreen(page, 'about');
  expect((await menu(page)).labels).toEqual(
    expect.arrayContaining([`Wersja ${pkg.version}`, '© 2026 Adateo Rafał Ciesielski']),
  );
});

for (const [id, fact] of [
  ['privacy', 'rciesielski.dev/privacy-policy'],
  ['licences', 'https://github.com/Cap-go/capacitor-native-purchases'],
] as const) {
  test(`shows the ${id} text, scrolls it by touch, keeps the place on a resize and removes it on back`, async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, ['settings', 'settings'], ['about', 'about'], [id, id]);
    const text = page.locator('.text-page');
    await expect(text).toContainText(fact);
    expect(await text.locator('a').count()).toBe(0);
    const box = await text.boundingBox();
    if (!box) throw new Error('no text page');
    await dragUp(page, box.x + box.width / 2, box.y + box.height / 2);
    const scrollTop = (): Promise<number> => text.evaluate((element) => element.scrollTop);
    await expect.poll(scrollTop).toBeGreaterThan(50);
    await expectScreen(page, id);

    await page.setViewportSize({ width: 700, height: 360 });
    await expect.poll(async () => (await text.boundingBox())?.width).toBe(box.width + 60);
    expect(await scrollTop()).toBeGreaterThan(50);

    await tap(page, 'back');
    await expectScreen(page, 'about');
    await expect(text).toHaveCount(0);
  });
}
