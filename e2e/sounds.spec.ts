import { expect, test, type Page } from '@playwright/test';
import { expectMenu, expectState, openApp, tapAnywhere, tapButton, waitForScoreReady } from './helpers';

const played = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window as unknown as { slideBuilderAudio: { played: () => string[] } }).slideBuilderAudio.played(),
  );

test('asks for one sound per accepted tap, start alone for Jedz, and none for a button that does nothing', async ({
  page,
}) => {
  await openApp(page);
  await expect.poll(() => played(page)).toEqual(['tap', 'tap', 'tap']);

  await tapButton(page, 'undo');
  await tapButton(page, 'clear');
  await tapButton(page, 'ride');
  await tapButton(page, 'straight');
  await tapButton(page, 'undo');
  await tapButton(page, 'straight');
  await tapButton(page, 'clear');
  await tapButton(page, 'straight');
  await tapButton(page, 'ride');
  await expectState(page, { screen: 'playing' });
  await expect
    .poll(() => played(page))
    .toEqual(['tap', 'tap', 'tap', 'place', 'undo', 'place', 'trash', 'place', 'start']);

  await tapAnywhere(page);
  await waitForScoreReady(page);
  await tapButton(page, 'levels');
  await expectMenu(page, { screen: 'levelSelect' });
  await expect
    .poll(() => played(page))
    .toEqual(['tap', 'tap', 'tap', 'place', 'undo', 'place', 'trash', 'place', 'start', 'feet', 'star1', 'tap']);
});
