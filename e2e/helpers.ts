import { expect, type Page } from '@playwright/test';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';

interface DebugWindow {
  slideBuilder?: DebugState | MenuDebugState;
}

export const debugState = (page: Page): Promise<DebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder as DebugState | undefined);

export const menuState = (page: Page): Promise<MenuDebugState | undefined> =>
  page.evaluate(() => (window as DebugWindow).slideBuilder as MenuDebugState | undefined);

type ExpectedMenu = { readonly [K in keyof MenuDebugState]?: unknown };

export const expectMenu = (page: Page, expected: ExpectedMenu): Promise<void> =>
  expect.poll(() => menuState(page)).toMatchObject(expected);

export const tapMenu = async (page: Page, id: string): Promise<void> => {
  const item = (await menuState(page))?.items.find((i) => i.id === id);
  if (!item) throw new Error(`no ${id} item on screen`);
  await page.touchscreen.tap(item.x + item.width / 2, item.y + item.height / 2);
};

export const openLevel = async (page: Page, index = 0): Promise<void> => {
  await expectMenu(page, { scene: 'menu', screen: 'home' });
  await tapMenu(page, 'play');
  await expectMenu(page, { screen: 'worldMap' });
  await tapMenu(page, 'world:w1');
  await expectMenu(page, { screen: 'levelSelect', worldId: 'w1' });
  await tapMenu(page, `level:${String(index)}`);
};

type Expected = { readonly [K in keyof DebugState]?: unknown };

export const expectState = (page: Page, expected: Expected, timeout?: number): Promise<void> =>
  expect.poll(() => debugState(page), timeout ? { timeout } : {}).toMatchObject(expected);

export const READY_TIMEOUT_MS = 10_000;

export const waitForScoreReady = async (page: Page): Promise<void> => {
  const started = Date.now();
  await expect
    .poll(() => debugState(page), { timeout: READY_TIMEOUT_MS, intervals: [50] })
    .toMatchObject({ scoreReady: true });
  // eslint-disable-next-line no-console -- CI logs show how long the score screen takes to get ready
  console.log(`score-ready after screen ${String(Date.now() - started)} ms`);
};

export const tapButton = async (page: Page, id: ButtonId): Promise<void> => {
  const button = (await debugState(page))?.buttons.find((b) => b.id === id);
  if (!button) throw new Error(`no ${id} button on screen`);
  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
};

export const openApp = async (page: Page): Promise<void> => {
  await page.goto('/');
  await openLevel(page);
  await expectState(page, { scene: 'ride', screen: 'build' });
};

export const tapAnywhere = (page: Page): Promise<void> => page.touchscreen.tap(400, 120);
