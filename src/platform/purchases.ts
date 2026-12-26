import { Capacitor } from '@capacitor/core';
import { NativePurchases, PURCHASE_TYPE, type NativePurchasesPlugin } from '@capgo/native-purchases';
import { PACK_IDS } from '../core/progress';

export type PurchaseRecord = Pick<
  Awaited<ReturnType<NativePurchasesPlugin['purchaseProduct']>>,
  'productIdentifier' | 'purchaseState' | 'isAcknowledged' | 'purchaseToken'
>;

export interface PurchasesPluginLike {
  purchaseProduct(options: Parameters<NativePurchasesPlugin['purchaseProduct']>[0]): Promise<PurchaseRecord>;
  getPurchases(options: { productType: PURCHASE_TYPE }): Promise<{ purchases: PurchaseRecord[] }>;
  acknowledgePurchase(options: { purchaseToken: string }): Promise<void>;
  getProducts(options: { productIdentifiers: string[]; productType: PURCHASE_TYPE }): Promise<{
    products: { identifier: string; priceString: string }[];
  }>;
}

export type SyncOutcome = { status: 'synced'; packs: readonly string[] } | { status: 'unavailable' };

export type PricesOutcome = { status: 'priced'; prices: Readonly<Record<string, string>> } | { status: 'unavailable' };

export type BuyOutcome =
  { status: 'purchased'; packId: string } | { status: 'pending' | 'cancelled' | 'unavailable' | 'failed' };

export interface Purchases {
  sync(): Promise<SyncOutcome>;
  buy(productId: string): Promise<BuyOutcome>;
  prices(): Promise<PricesOutcome>;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
// How long a purchase may stay unanswered once the game is back in front before the queue moves on.
export const BUY_GRACE_MS = 30_000;

// Java sends Purchase.PurchaseState: the typings are right that "1" is purchased, but pending is "2", not "0".
const PURCHASED = '1';

const UNAVAILABLE_CODES: readonly unknown[] = [
  'NETWORK_ERROR',
  'SERVICE_UNAVAILABLE',
  'SERVICE_DISCONNECTED',
  'SERVICE_TIMEOUT',
  'BILLING_SETUP_TIMEOUT',
  'BILLING_SETUP_FAILED',
  'BILLING_UNAVAILABLE',
  'FEATURE_NOT_SUPPORTED',
  'QUERY_PURCHASES_FAILED',
  'BILLING_CLIENT_CLOSED',
];

const errorCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

const rejected = (error: unknown): BuyOutcome => {
  const code = errorCode(error);
  if (code === 'USER_CANCELED') return { status: 'cancelled' };
  if (code === 'PURCHASE_PENDING') return { status: 'pending' };
  return { status: UNAVAILABLE_CODES.includes(code) ? 'unavailable' : 'failed' };
};

const withTimeout = <T>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      resolve(onTimeout);
    }, ms);
    void work.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });

export const createPurchases = (
  plugin: PurchasesPluginLike = NativePurchases,
  // The web stub of the plugin reports an empty purchase list, which would wipe bought packs.
  isAvailable: () => boolean = () => Capacitor.getPlatform() === 'android',
  // The plugin sometimes never answers; buy() has no timeout while the Play sheet is open; see the release below.
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  buyGraceMs: number = BUY_GRACE_MS,
): Purchases => {
  // Nothing may query Play while its sheet is open, so calls run one at a time behind a pending buy().
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };

  // A sync or prices call only runs once the game is back in front, which means the sheet is closed.
  // If the purchase still has no answer then, it is let go: a later sync finds and confirms it in Play.
  let release: (() => void) | undefined;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  const enqueueBehindBuy = <T>(task: () => Promise<T>): Promise<T> => {
    if (release && releaseTimer === undefined) releaseTimer = setTimeout(release, buyGraceMs);
    return enqueue(task);
  };

  // Not awaited: an unanswered acknowledge must not hold back packs Play has confirmed.
  const acknowledge = ({ isAcknowledged, purchaseToken }: PurchaseRecord): void => {
    if (isAcknowledged !== false || !purchaseToken) return;
    void plugin.acknowledgePurchase({ purchaseToken }).catch(() => undefined);
  };

  const query = async (): Promise<PurchaseRecord[]> => {
    const { purchases } = await plugin.getPurchases({ productType: PURCHASE_TYPE.INAPP });
    const known = purchases.filter((purchase) => PACK_IDS.includes(purchase.productIdentifier));
    known.filter((purchase) => purchase.purchaseState === PURCHASED).forEach(acknowledge);
    return known;
  };

  const grant = (packId: string): BuyOutcome => ({ status: 'purchased', packId });

  const resolveOwned = async (productId: string): Promise<BuyOutcome> => {
    try {
      const matches = (await query()).filter((purchase) => purchase.productIdentifier === productId);
      if (matches.some((purchase) => purchase.purchaseState === PURCHASED)) return grant(productId);
      return { status: matches.length > 0 ? 'pending' : 'failed' };
    } catch (error) {
      return rejected(error);
    }
  };

  const runSync = async (): Promise<SyncOutcome> => {
    try {
      const owned = (await query()).filter((purchase) => purchase.purchaseState === PURCHASED);
      return { status: 'synced', packs: [...new Set(owned.map((purchase) => purchase.productIdentifier))] };
    } catch {
      return { status: 'unavailable' };
    }
  };

  const runPrices = async (): Promise<PricesOutcome> => {
    try {
      const { products } = await plugin.getProducts({
        productIdentifiers: [...PACK_IDS],
        productType: PURCHASE_TYPE.INAPP,
      });
      const entries = products
        .filter(({ identifier, priceString }) => PACK_IDS.includes(identifier) && priceString !== '')
        .map(({ identifier, priceString }) => [identifier, priceString] as const);
      return entries.length > 0 ? { status: 'priced', prices: Object.fromEntries(entries) } : { status: 'unavailable' };
    } catch {
      return { status: 'unavailable' };
    }
  };

  const runBuy = async (productId: string): Promise<BuyOutcome> => {
    try {
      const purchase = await plugin.purchaseProduct({
        productIdentifier: productId,
        productType: PURCHASE_TYPE.INAPP,
        isConsumable: false,
        autoAcknowledgePurchases: true,
      });
      if (purchase.purchaseState !== PURCHASED) return { status: 'pending' };
      if (purchase.productIdentifier !== productId) return { status: 'failed' };
      acknowledge(purchase);
      return grant(productId);
    } catch (error) {
      return errorCode(error) === 'ITEM_ALREADY_OWNED' ? resolveOwned(productId) : rejected(error);
    }
  };

  return {
    sync: () =>
      isAvailable()
        ? enqueueBehindBuy(() => withTimeout(runSync(), timeoutMs, { status: 'unavailable' }))
        : Promise.resolve({ status: 'unavailable' }),

    prices: () =>
      isAvailable()
        ? enqueueBehindBuy(() => withTimeout(runPrices(), timeoutMs, { status: 'unavailable' }))
        : Promise.resolve({ status: 'unavailable' }),

    buy: (productId: string): Promise<BuyOutcome> => {
      if (!isAvailable()) return Promise.resolve({ status: 'unavailable' });
      if (!PACK_IDS.includes(productId)) return Promise.resolve({ status: 'failed' });
      let abandoned = false;
      const released = new Promise<BuyOutcome>((resolve) => {
        release = (): void => {
          abandoned = true;
          resolve({ status: 'pending' });
        };
      });
      const mine = release;
      // a late answer of a released purchase is dropped: the sync that follows grants the pack;
      // the outer race also frees a buy that never reached the head of the queue
      return Promise.race([
        enqueue(() => (abandoned ? Promise.resolve(released) : Promise.race([runBuy(productId), released]))),
        released,
      ]).finally(() => {
        if (release !== mine) return;
        clearTimeout(releaseTimer);
        release = undefined;
        releaseTimer = undefined;
      });
    },
  };
};
