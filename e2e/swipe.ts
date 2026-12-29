import type { Page } from '@playwright/test';

// one finger from `from` through the horizontal offsets; the drag is spelled out for the reason in settings.spec.ts
export const swipe = async (page: Page, from: { x: number; y: number }, offsets: readonly number[]): Promise<void> => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  let at = 0;
  for (const offset of offsets) {
    for (let step = 1; step <= 8; step++) {
      await page.waitForTimeout(16);
      const x = from.x + at + ((offset - at) * step) / 8;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from.y }] });
    }
    at = offset;
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
};
