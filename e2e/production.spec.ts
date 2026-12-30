import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import sounds from '../src/content/sounds.json' with { type: 'json' };
import { gearRect } from '../src/render/utils/settingsLayout';
import { settingsView } from '../src/render/utils/settingsView';

// Runs against the player's bundle (`vite build`, no --mode e2e): no debug state, no fake plugins and no audio
// handle exist there, so the screens are driven by layout the app computes and read back from storage and the
// instrumented Web Audio API.

interface Probe {
  contexts: number;
  starts: number;
  decoded: number;
  decodeFailed: number;
  fetched: number;
}

interface ProbeWindow {
  __probe: Probe;
}

const SETTINGS_KEY = 'CapacitorStorage.slidebuilder.settings';
const ASSETS = new URL('../dist-production/assets/', import.meta.url);

const instrument = (): void => {
  const scope = window as unknown as Record<string, unknown> & ProbeWindow;
  const probe: Probe = { contexts: 0, starts: 0, decoded: 0, decodeFailed: 0, fetched: 0 };
  scope.__probe = probe;
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const native = scope[name] as (new () => object) | undefined;
    if (!native) continue;
    scope[name] = class extends native {
      constructor() {
        super();
        probe.contexts += 1;
      }
    };
  }
  // small files are inlined as data: urls, so a network listener would miss them
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>): Promise<Response> => {
    const response = await nativeFetch(...args);
    if (response.ok && (response.headers.get('content-type') ?? '').startsWith('audio/')) probe.fetched += 1;
    return response;
  };
  const base = BaseAudioContext.prototype;
  // re-applied with the right `this` below
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const decode = base.decodeAudioData;
  base.decodeAudioData = function (this: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
    const result = decode.call<BaseAudioContext, [ArrayBuffer], Promise<AudioBuffer>>(this, data);
    result.then(
      () => (probe.decoded += 1),
      () => (probe.decodeFailed += 1),
    );
    return result;
  };
  // re-applied with the right `this` below
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...args: Parameters<typeof start>
  ): void {
    probe.starts += 1;
    start.apply(this, args);
  };
};

const probe = (page: Page): Promise<Probe> => page.evaluate(() => (window as unknown as ProbeWindow).__probe);

const settings = (page: Page): Promise<Record<string, unknown>> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>, SETTINGS_KEY);

const tapAt = async (page: Page, rect: { x: number; y: number; width: number; height: number }): Promise<void> => {
  await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
};

const openSettings = async (page: Page): Promise<(id: 'sound' | 'vibration') => Promise<void>> => {
  const size = page.viewportSize();
  if (!size) throw new Error('no viewport');
  const safe = { top: 0, right: 0, bottom: 0, left: 0 };
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await tapAt(page, gearRect(size, safe));
  const rows = settingsView(size, safe, '', false, { sound: true, vibration: true }).items;
  return async (id) => {
    const row = rows.find((item) => item.id === id);
    if (!row) throw new Error(`the settings screen has no ${id} row`);
    await tapAt(page, row.rect);
  };
};

test('the Sounds and Vibration switches exist and the choice is stored', async ({ page }) => {
  await page.addInitScript(instrument);
  const toggle = await openSettings(page);
  await toggle('vibration');
  await expect.poll(() => settings(page)).toMatchObject({ vibration: false });
  await toggle('vibration');
  await expect.poll(() => settings(page)).toMatchObject({ vibration: true });
  await toggle('sound');
  await expect.poll(() => settings(page)).toMatchObject({ sound: false });
});

test('opens one audio context, fetches and decodes all sound files, and plays on a tap', async ({ page }) => {
  await page.addInitScript(instrument);
  await openSettings(page);
  await expect.poll(async () => (await probe(page)).decoded).toBe(sounds.length);
  expect(sounds).toHaveLength(15);

  await expect.poll(async () => (await probe(page)).starts).toBeGreaterThan(0);
  expect(await probe(page)).toMatchObject({ contexts: 1, decodeFailed: 0, fetched: sounds.length });
});

test('is silent when the Sounds switch is off', async ({ page }) => {
  await page.addInitScript(instrument);
  const toggle = await openSettings(page);
  await expect.poll(async () => (await probe(page)).starts).toBeGreaterThan(0);
  const heard = (await probe(page)).starts;
  await toggle('vibration');
  await expect.poll(async () => (await probe(page)).starts).toBeGreaterThan(heard);
  await toggle('vibration');
  await toggle('sound');
  await expect.poll(() => settings(page)).toMatchObject({ sound: false });
  const before = (await probe(page)).starts;
  await toggle('vibration');
  await toggle('vibration');
  await expect.poll(() => settings(page)).toMatchObject({ vibration: true });
  await page.waitForTimeout(500);
  expect((await probe(page)).starts).toBe(before);
});

test('ships only the finished worlds: no Mine world, name or file in the bundle', () => {
  const files = readdirSync(ASSETS);
  expect(files.filter((name) => /mine|kopal/i.test(name))).toEqual([]);
  const code = files
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(new URL(name, ASSETS), 'utf8'))
    .join('\n');
  expect(code).toContain('Tęcza');
  expect(code).not.toMatch(/Kopalni|["']Mine["']|["']w5["']|["']w5-l/);
});
