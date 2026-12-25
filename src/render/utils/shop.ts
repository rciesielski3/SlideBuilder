import type { BuyOutcome, PricesOutcome, SyncOutcome } from '../../platform/purchases';
import type { UiKey } from '../uiStrings';

export type PriceState =
  | { readonly status: 'loading' | 'unavailable' }
  | { readonly status: 'ready'; readonly prices: Readonly<Record<string, string>> };

export const priceState = (outcome: PricesOutcome): PriceState =>
  outcome.status === 'priced' ? { status: 'ready', prices: outcome.prices } : { status: 'unavailable' };

/** What a finished purchase tells the player; a cancelled one says nothing, a bought one shows in the counter. */
export const buyMessage = (outcome: BuyOutcome): UiKey | undefined => {
  switch (outcome.status) {
    case 'pending':
      return 'keys.pending';
    case 'unavailable':
      return 'keys.offline';
    case 'failed':
      return 'keys.failed';
    case 'purchased':
    case 'cancelled':
      return undefined;
  }
};

// "not found" is only true after Play answered with an empty list
export const restoreMessage = (outcome: SyncOutcome): UiKey => {
  if (outcome.status === 'unavailable') return 'keys.offline';
  return outcome.packs.length > 0 ? 'keys.restored' : 'keys.notFound';
};

/** After these a silent sync catches up with whatever Play has. */
export const needsFollowUp = (outcome: BuyOutcome): boolean =>
  outcome.status === 'pending' || outcome.status === 'failed';
