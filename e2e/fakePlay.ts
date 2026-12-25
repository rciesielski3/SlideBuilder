import type { Page } from '@playwright/test';

export interface FakePlay {
  /** The price strings Google Play would send; `null` makes the price list unavailable. */
  prices: Record<string, string> | null;
  /** The packs the player owns on Google Play. */
  owned: string[];
  /** Makes every sync fail as if Play could not be reached. */
  syncUnavailable: boolean;
  /** What the next purchase ends with; a bought pack joins `owned`. */
  nextBuy: { status: 'purchased' | 'pending' | 'cancelled' | 'unavailable' | 'failed' };
  /** While true a purchase stays open, as when the Play sheet is on screen. */
  holdBuy: boolean;
  calls: string[];
}

export const PRICES = { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' };

declare global {
  interface Window {
    fakePlay: FakePlay;
  }
}

// planted before the app boots; the e2e build looks for it, a production build never does
export const installFakePlay = (page: Page, initial: Partial<FakePlay> = {}): ReturnType<Page['addInitScript']> =>
  page.addInitScript((start) => {
    const play: FakePlay = {
      prices: { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' },
      owned: [],
      syncUnavailable: false,
      nextBuy: { status: 'purchased' as const },
      holdBuy: false,
      calls: [],
      ...start,
    };
    window.fakePlay = play;
    const wait = async (): Promise<void> => {
      while (play.holdBuy) await new Promise((done) => setTimeout(done, 20));
    };
    (window as unknown as { slideBuilderPurchases: unknown }).slideBuilderPurchases = {
      prices: (): Promise<unknown> => {
        play.calls.push('prices');
        return Promise.resolve(play.prices ? { status: 'priced', prices: play.prices } : { status: 'unavailable' });
      },
      sync: (): Promise<unknown> => {
        play.calls.push('sync');
        return Promise.resolve(
          play.syncUnavailable ? { status: 'unavailable' } : { status: 'synced', packs: [...play.owned] },
        );
      },
      buy: async (packId: string): Promise<unknown> => {
        play.calls.push(`buy:${packId}`);
        await wait();
        const outcome = play.nextBuy;
        if (outcome.status !== 'purchased') return outcome;
        if (!play.owned.includes(packId)) play.owned.push(packId);
        return { status: 'purchased', packId };
      },
    };
  }, initial);

export const setPlay = (page: Page, patch: Partial<FakePlay>): Promise<void> =>
  page.evaluate((next) => {
    Object.assign(window.fakePlay, next);
  }, patch);

export const playCalls = (page: Page): Promise<string[]> => page.evaluate(() => [...window.fakePlay.calls]);
