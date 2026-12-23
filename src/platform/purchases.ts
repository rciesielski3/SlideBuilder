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
}

export type SyncOutcome =
  { status: 'synced'; packs: readonly string[] } | { status: 'unavailable' } | { status: 'stale' };

export type BuyOutcome =
  { status: 'purchased'; packId: string } | { status: 'pending' | 'cancelled' | 'unavailable' | 'failed' };

export interface Purchases {
  sync(): Promise<SyncOutcome>;
  buy(productId: string): Promise<BuyOutcome>;
}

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

export const createPurchases = (
  plugin: PurchasesPluginLike = NativePurchases,
  // The web stub of the plugin reports an empty purchase list, which would wipe bought packs.
  isAvailable: () => boolean = () => Capacitor.getPlatform() === 'android',
): Purchases => {
  let grants = 0;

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

  const grant = (packId: string): BuyOutcome => {
    grants += 1;
    return { status: 'purchased', packId };
  };

  const resolveOwned = async (productId: string): Promise<BuyOutcome> => {
    try {
      const matches = (await query()).filter((purchase) => purchase.productIdentifier === productId);
      if (matches.some((purchase) => purchase.purchaseState === PURCHASED)) return grant(productId);
      return { status: matches.length > 0 ? 'pending' : 'failed' };
    } catch (error) {
      return rejected(error);
    }
  };

  return {
    async sync(): Promise<SyncOutcome> {
      if (!isAvailable()) return { status: 'unavailable' };
      const grantsBefore = grants;
      try {
        const owned = (await query()).filter((purchase) => purchase.purchaseState === PURCHASED);
        // A list requested before a purchase succeeded may lack it and would take the new pack away.
        if (grants !== grantsBefore) return { status: 'stale' };
        return { status: 'synced', packs: [...new Set(owned.map((purchase) => purchase.productIdentifier))] };
      } catch {
        return { status: 'unavailable' };
      }
    },

    async buy(productId: string): Promise<BuyOutcome> {
      if (!isAvailable()) return { status: 'unavailable' };
      if (!PACK_IDS.includes(productId)) return { status: 'failed' };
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
    },
  };
};
