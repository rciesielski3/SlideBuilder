import { expect, test } from '@playwright/test';

interface DebugWindow {
  slideBuilder?: { scene?: string; outcome?: string; ragdollFrames?: number };
}

test('boots the ride scene and simulates a run', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as DebugWindow).slideBuilder?.scene)).toBe('ride');
  const outcome = await page.evaluate(() => (window as DebugWindow).slideBuilder?.outcome);
  expect(['finished', 'flew-off', 'stalled', 'timeout']).toContain(outcome);
  const ragdollFrames = await page.evaluate(() => (window as DebugWindow).slideBuilder?.ragdollFrames);
  expect(ragdollFrames).toBeGreaterThan(0);
});
