import { expect, test, type Page } from '@playwright/test';
import type { MenuDebugState } from '../src/render/debugTypes';

interface DebugWindow {
  slideBuilder?: { screen: string; items?: { id: string; x: number; y: number; width: number; height: number }[] };
  slideBuilderAudio: { vibrated: () => string[]; playSound: (event: string) => void };
}

const screenOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => (window as unknown as DebugWindow).slideBuilder?.screen);

const tap = async (page: Page, id: string): Promise<void> => {
  const current = await page.evaluate(() => (window as unknown as DebugWindow).slideBuilder as MenuDebugState);
  const target = current.items.find((item) => item.id === id);
  if (!target) throw new Error(`no ${id} on screen`);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
};

const openSettings = async (page: Page): Promise<void> => {
  await expect.poll(() => screenOf(page)).toBe('home');
  await tap(page, 'settings');
  await expect.poll(() => screenOf(page)).toBe('settings');
};

const vibrated = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as DebugWindow).slideBuilderAudio.vibrated());

const sound = (page: Page, event: string): Promise<void> =>
  page.evaluate((e) => {
    (window as unknown as DebugWindow).slideBuilderAudio.playSound(e);
  }, event);

test('vibrates for landings, stars and rewards, not for taps, and follows the vibration switch across a restart', async ({
  page,
}) => {
  await page.goto('/');
  await openSettings(page);
  await sound(page, 'tap');
  await sound(page, 'feet');
  await sound(page, 'star1');
  await sound(page, 'reward');
  expect(await vibrated(page)).toEqual(['medium', 'light', 'success']);

  await tap(page, 'vibration');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('CapacitorStorage.slidebuilder.settings')))
    .toContain('"vibration":false');
  await sound(page, 'fall');
  expect(await vibrated(page)).toEqual(['medium', 'light', 'success']);

  await page.reload();
  await openSettings(page);
  await sound(page, 'fall');
  expect(await vibrated(page)).toEqual([]);

  await tap(page, 'vibration');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('CapacitorStorage.slidebuilder.settings')))
    .toContain('"vibration":true');
  await sound(page, 'fall');
  expect(await vibrated(page)).toEqual(['medium']);
});

test('still vibrates with the sound switched off', async ({ page }) => {
  await page.goto('/');
  await openSettings(page);
  await tap(page, 'sound');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('CapacitorStorage.slidebuilder.settings')))
    .toContain('"sound":false');
  await sound(page, 'star3');
  expect(await vibrated(page)).toEqual(['medium']);
});
