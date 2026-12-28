import { expect, test } from '@playwright/test';
import type { DebugState, MenuDebugState } from '../src/render/debugTypes';
import { css, PALETTE } from '../src/render/theme';

test.use({ viewport: { width: 640, height: 360 } });

test('shows the bar colour between the piece buttons', async ({ page }) => {
  const read = <T>(): Promise<T | undefined> =>
    page.evaluate(() => (window as unknown as { slideBuilder?: unknown }).slideBuilder as never);
  const tap = async (id: string): Promise<void> => {
    await expect.poll(async () => (await read<MenuDebugState>())?.items.map((item) => item.id)).toContain(id);
    const item = (await read<MenuDebugState>())?.items.find((i) => i.id === id);
    if (!item) throw new Error(`no ${id} item on screen`);
    await page.touchscreen.tap(item.x + item.width / 2, item.y + item.height / 2);
  };
  await page.goto('/');
  for (const id of ['play', 'world:w1', 'level:0']) await tap(id);
  await expect.poll(async () => (await read<DebugState>())?.screen).toBe('build');

  const buttons = (await read<DebugState>())?.buttons ?? [];
  const tools = buttons.filter(({ id }) => id !== 'back' && id !== 'clear' && id !== 'ride').sort((a, b) => a.x - b.x);
  expect(tools.length).toBeGreaterThan(1);
  for (const [i, next] of tools.slice(1).entries()) {
    const left = tools[i] ?? next;
    const clip = {
      x: Math.floor((left.x + left.width + next.x) / 2),
      y: next.y + next.height / 2,
      width: 1,
      height: 1,
    };
    const png = await page.screenshot({ clip });
    const colour = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(image, 0, 0);
      const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
      return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
    }, png.toString('base64'));
    expect(colour, `between ${left.id} and ${next.id}`).toBe(css(PALETTE.strip));
  }
});
