import { expect, test, type Page } from '@playwright/test';

interface AudioStatus {
  state: string;
  loaded: number;
  failed: number;
  enabled: boolean;
  active: boolean;
}

interface AudioWindow {
  slideBuilderAudio?: { status: () => AudioStatus };
}

const status = (page: Page): Promise<AudioStatus | undefined> =>
  page.evaluate(() => (window as AudioWindow).slideBuilderAudio?.status());

test('stays silent in the e2e build and reports it', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => status(page)).toMatchObject({ state: 'off', enabled: true, active: true });
});

test('loads every bundled sound when the page asks for the real engine', async ({ page }) => {
  await page.goto('/?audio=1');
  await expect.poll(async () => (await status(page))?.loaded).toBe(15);
  expect(await status(page)).toMatchObject({ failed: 0 });
});
