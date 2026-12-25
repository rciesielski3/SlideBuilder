import { describe, expect, it } from 'vitest';
import type { BuyOutcome } from '../../platform/purchases';
import { buyMessage, needsFollowUp, priceState, restoreMessage } from './shop';

describe('shop messages', () => {
  it('says nothing about a purchase that went through or was cancelled', () => {
    expect(buyMessage({ status: 'purchased', packId: 'keys_1' })).toBeUndefined();
    expect(buyMessage({ status: 'cancelled' })).toBeUndefined();
  });

  it('tells a waiting payment, a lost connection and a failure apart', () => {
    expect(buyMessage({ status: 'pending' })).toBe('keys.pending');
    expect(buyMessage({ status: 'unavailable' })).toBe('keys.offline');
    expect(buyMessage({ status: 'failed' })).toBe('keys.failed');
  });

  it('follows up with one more sync only after a pending or failed purchase', () => {
    expect(['pending', 'failed'].map((status) => needsFollowUp({ status } as BuyOutcome))).toEqual([true, true]);
    expect(needsFollowUp({ status: 'purchased', packId: 'keys_1' })).toBe(false);
    expect(needsFollowUp({ status: 'cancelled' })).toBe(false);
    expect(needsFollowUp({ status: 'unavailable' })).toBe(false);
  });

  it('says purchases were found only when Play listed some, and never says none were found without an answer', () => {
    expect(restoreMessage({ status: 'synced', packs: ['keys_3'] })).toBe('keys.restored');
    expect(restoreMessage({ status: 'synced', packs: [] })).toBe('keys.notFound');
    expect(restoreMessage({ status: 'unavailable' })).toBe('keys.offline');
  });

  it('keeps the price strings of Play as they are and calls a missing answer unavailable', () => {
    expect(priceState({ status: 'priced', prices: { keys_1: '4,99 zł' } })).toEqual({
      status: 'ready',
      prices: { keys_1: '4,99 zł' },
    });
    expect(priceState({ status: 'unavailable' })).toEqual({ status: 'unavailable' });
  });
});
