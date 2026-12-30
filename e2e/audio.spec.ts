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

test('opens a single audio context and still plays sounds', async ({ page }) => {
  await page.addInitScript(() => {
    const scope = window as unknown as Record<string, unknown> & { __contexts: number; __starts: number };
    scope.__contexts = 0;
    scope.__starts = 0;
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      const native = scope[name] as (new () => object) | undefined;
      if (!native) continue;
      scope[name] = class extends native {
        constructor() {
          super();
          scope.__contexts += 1;
        }
      };
    }
    const proto = AudioBufferSourceNode.prototype;
    // re-applied with the right `this` below
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = proto.start;
    proto.start = function (this: AudioBufferSourceNode, ...args: Parameters<typeof original>): void {
      scope.__starts += 1;
      original.apply(this, args);
    };
  });
  await page.goto('/?audio=1');
  await expect.poll(async () => (await status(page))?.loaded).toBe(15);
  await page.mouse.click(10, 10);
  await expect.poll(async () => (await status(page))?.state).toBe('running');
  await page.evaluate(() => {
    (window as unknown as { slideBuilderAudio: { playSound: (event: string) => void } }).slideBuilderAudio.playSound(
      'tap',
    );
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __starts: number }).__starts)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __contexts: number }).__contexts)).toBe(1);
});
