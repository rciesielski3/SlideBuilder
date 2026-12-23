import { Capacitor } from '@capacitor/core';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { addPack, freshProgress, isOwned, keysAvailable, replaceKnownPacks, type Progress } from '../core/progress';
import {
  createPurchases,
  type BuyOutcome,
  type PurchaseRecord,
  type Purchases,
  type PurchasesPluginLike,
  type SyncOutcome,
} from './purchases';

const record = (productIdentifier: string, patch: Partial<PurchaseRecord> = {}): PurchaseRecord => ({
  productIdentifier,
  purchaseState: '1',
  isAcknowledged: true,
  purchaseToken: `token-${productIdentifier}`,
  ...patch,
});

const rejection = (code: string): Error => Object.assign(new Error('rejected'), { code });
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);
const deferred = <T>(): { promise: Promise<T>; resolve: (value: T) => void } => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

type FakePlugin = {
  [Name in keyof PurchasesPluginLike]: Mock<PurchasesPluginLike[Name]>;
};

const fakePlugin = (): FakePlugin => ({
  purchaseProduct: vi.fn<PurchasesPluginLike['purchaseProduct']>(({ productIdentifier }) =>
    Promise.resolve(record(productIdentifier)),
  ),
  getPurchases: vi.fn<PurchasesPluginLike['getPurchases']>(() => Promise.resolve({ purchases: [] })),
  acknowledgePurchase: vi.fn<PurchasesPluginLike['acknowledgePurchase']>(() => Promise.resolve()),
});

const owning = (...purchases: PurchaseRecord[]): FakePlugin => {
  const plugin = fakePlugin();
  plugin.getPurchases.mockResolvedValue({ purchases });
  return plugin;
};

const rejectingBuy = (code: string): FakePlugin => {
  const plugin = fakePlugin();
  plugin.purchaseProduct.mockRejectedValue(rejection(code));
  return plugin;
};

const onAndroid = (plugin: PurchasesPluginLike): Purchases => createPurchases(plugin, () => true);

const apply = (progress: Progress, outcome: BuyOutcome | SyncOutcome): Progress => {
  if (outcome.status === 'purchased') return addPack(progress, outcome.packId);
  if (outcome.status === 'synced') return replaceKnownPacks(progress, outcome.packs);
  return progress;
};

const paid: Progress = { ...freshProgress(), packs: ['keys_3'], keyUnlocked: ['skin:cap'] };

describe('buy', () => {
  it.each(['keys_1', 'keys_3', 'keys_all'])('buys %s as a non-consumable acknowledged product', async (productId) => {
    const plugin = fakePlugin();
    expect(await onAndroid(plugin).buy(productId)).toEqual({ status: 'purchased', packId: productId });
    expect(plugin.purchaseProduct).toHaveBeenCalledWith({
      productIdentifier: productId,
      productType: 'inapp',
      isConsumable: false,
      autoAcknowledgePurchases: true,
    });
    expect(plugin.acknowledgePurchase).not.toHaveBeenCalled();
  });

  it('grants and retries the acknowledge when the plugin could not acknowledge', async () => {
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockResolvedValue(record('keys_1', { isAcknowledged: false }));
    plugin.acknowledgePurchase.mockRejectedValue(rejection('ERROR'));
    expect(await onAndroid(plugin).buy('keys_1')).toEqual({ status: 'purchased', packId: 'keys_1' });
    expect(plugin.acknowledgePurchase).toHaveBeenCalledWith({ purchaseToken: 'token-keys_1' });
  });

  it.each([
    ['USER_CANCELED', 'cancelled'],
    ['PURCHASE_PENDING', 'pending'],
    ['NETWORK_ERROR', 'unavailable'],
    ['SERVICE_UNAVAILABLE', 'unavailable'],
    ['SERVICE_DISCONNECTED', 'unavailable'],
    ['SERVICE_TIMEOUT', 'unavailable'],
    ['BILLING_SETUP_TIMEOUT', 'unavailable'],
    ['BILLING_SETUP_FAILED', 'unavailable'],
    ['BILLING_UNAVAILABLE', 'unavailable'],
    ['FEATURE_NOT_SUPPORTED', 'unavailable'],
    ['QUERY_PURCHASES_FAILED', 'unavailable'],
    ['BILLING_CLIENT_CLOSED', 'unavailable'],
    ['DEVELOPER_ERROR', 'failed'],
    ['toString', 'failed'],
  ])('reports %s as %s and changes nothing', async (code, status) => {
    const outcome = await onAndroid(rejectingBuy(code)).buy('keys_1');
    expect(outcome).toEqual({ status });
    expect(apply(paid, outcome)).toEqual(paid);
  });

  it('reports a rejection without a code as failed, whatever its message says', async () => {
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockRejectedValue(new Error('USER_CANCELED'));
    expect(await onAndroid(plugin).buy('keys_1')).toEqual({ status: 'failed' });
  });

  it.each(['0', '2', undefined])('grants nothing for a returned purchase state %s', async (purchaseState) => {
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockResolvedValue(record('keys_1', { purchaseState, isAcknowledged: false }));
    expect(await onAndroid(plugin).buy('keys_1')).toEqual({ status: 'pending' });
    expect(plugin.acknowledgePurchase).not.toHaveBeenCalled();
  });

  it('grants nothing when Play answers with another product', async () => {
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockResolvedValue(record('keys_all'));
    expect(await onAndroid(plugin).buy('keys_1')).toEqual({ status: 'failed' });
  });

  it('does not ask Play for a product it does not sell', async () => {
    const plugin = fakePlugin();
    expect(await onAndroid(plugin).buy('keys_99')).toEqual({ status: 'failed' });
    expect(plugin.purchaseProduct).not.toHaveBeenCalled();
  });

  it('grants a pending purchase once a later sync reports it as purchased', async () => {
    const plugin = rejectingBuy('PURCHASE_PENDING');
    plugin.getPurchases
      .mockResolvedValueOnce({ purchases: [record('keys_3', { purchaseState: '2' })] })
      .mockResolvedValueOnce({ purchases: [record('keys_3')] });
    const purchases = onAndroid(plugin);
    let progress = apply(freshProgress(), await purchases.buy('keys_3'));
    progress = apply(progress, await purchases.sync());
    expect(keysAvailable(progress)).toBe(0);
    progress = apply(progress, await purchases.sync());
    expect(keysAvailable(progress)).toBe(3);
  });
});

describe('buy of an already owned item', () => {
  const owned = (...purchases: PurchaseRecord[]): FakePlugin => {
    const plugin = owning(...purchases);
    plugin.purchaseProduct.mockRejectedValue(rejection('ITEM_ALREADY_OWNED'));
    return plugin;
  };

  it('grants it when the purchase list shows it as purchased, and acknowledges it', async () => {
    const plugin = owned(record('keys_3', { isAcknowledged: false }));
    expect(await onAndroid(plugin).buy('keys_3')).toEqual({ status: 'purchased', packId: 'keys_3' });
    expect(plugin.acknowledgePurchase).toHaveBeenCalledWith({ purchaseToken: 'token-keys_3' });
  });

  it('stays pending when the purchase list shows it as pending', async () => {
    const plugin = owned(record('keys_3', { purchaseState: '2' }));
    expect(await onAndroid(plugin).buy('keys_3')).toEqual({ status: 'pending' });
  });

  it('fails when the purchase list does not contain it', async () => {
    expect(await onAndroid(owned(record('keys_1'))).buy('keys_3')).toEqual({ status: 'failed' });
  });

  it('discards a list requested before the owned item was granted', async () => {
    const list = deferred<{ purchases: PurchaseRecord[] }>();
    const plugin = owned(record('keys_3'));
    plugin.getPurchases.mockReturnValueOnce(list.promise);
    const purchases = onAndroid(plugin);
    const syncing = purchases.sync();
    expect(await purchases.buy('keys_3')).toEqual({ status: 'purchased', packId: 'keys_3' });
    list.resolve({ purchases: [] });
    expect(await syncing).toEqual({ status: 'stale' });
  });

  it('is unavailable when the purchase list cannot be read', async () => {
    const plugin = owned();
    plugin.getPurchases.mockRejectedValue(rejection('QUERY_PURCHASES_FAILED'));
    expect(await onAndroid(plugin).buy('keys_3')).toEqual({ status: 'unavailable' });
  });
});

describe('sync', () => {
  it('asks Play for one-time purchases and returns the owned known packs', async () => {
    const plugin = owning(record('keys_1'), record('keys_all'), record('keys_1'), record('keys_99'));
    expect(await onAndroid(plugin).sync()).toEqual({ status: 'synced', packs: ['keys_1', 'keys_all'] });
    expect(plugin.getPurchases).toHaveBeenCalledWith({ productType: 'inapp' });
  });

  it.each(['0', '2', undefined])('does not count purchase state %s as owned', async (purchaseState) => {
    const plugin = owning(record('keys_1', { purchaseState, isAcknowledged: false }));
    expect(await onAndroid(plugin).sync()).toEqual({ status: 'synced', packs: [] });
    expect(plugin.acknowledgePurchase).not.toHaveBeenCalled();
  });

  it.each(['NETWORK_ERROR', 'QUERY_PURCHASES_FAILED', 'DEVELOPER_ERROR'])(
    'takes nothing away when the query fails with %s',
    async (code) => {
      const plugin = fakePlugin();
      plugin.getPurchases.mockRejectedValue(rejection(code));
      const outcome = await onAndroid(plugin).sync();
      expect(outcome).toEqual({ status: 'unavailable' });
      expect(apply(paid, outcome)).toEqual(paid);
    },
  );

  it('removes refunded keys but keeps the item already unlocked with one', async () => {
    const progress = apply(paid, await onAndroid(fakePlugin()).sync());
    expect(progress.packs).toEqual([]);
    expect(keysAvailable(progress)).toBe(0);
    expect(isOwned(progress, 'skin:cap', ['skin:cap', 'skin:scarf'])).toBe(true);
  });

  it('removes pack-only items after a refund of keys_all but keeps key-unlocked ones', async () => {
    const keyable = ['skin:cap', 'skin:scarf'];
    const progress = apply({ ...paid, packs: ['keys_all'] }, await onAndroid(fakePlugin()).sync());
    expect(isOwned(progress, 'skin:scarf', keyable)).toBe(false);
    expect(isOwned(progress, 'skin:cap', keyable)).toBe(true);
  });

  it('acknowledges unacknowledged purchases and retries on the next sync after a failure', async () => {
    const plugin = owning(record('keys_1', { isAcknowledged: false }), record('keys_3'));
    plugin.acknowledgePurchase.mockRejectedValueOnce(rejection('ERROR'));
    const purchases = onAndroid(plugin);
    const expected = { status: 'synced', packs: ['keys_1', 'keys_3'] };
    expect(await purchases.sync()).toEqual(expected);
    expect(await purchases.sync()).toEqual(expected);
    expect(plugin.acknowledgePurchase.mock.calls).toEqual([
      [{ purchaseToken: 'token-keys_1' }],
      [{ purchaseToken: 'token-keys_1' }],
    ]);
  });

  it('does not acknowledge a product it does not sell', async () => {
    const plugin = owning(record('keys_99', { isAcknowledged: false }));
    await onAndroid(plugin).sync();
    expect(plugin.acknowledgePurchase).not.toHaveBeenCalled();
  });

  it('leaves no unhandled rejection when an acknowledge fails', async () => {
    const plugin: PurchasesPluginLike = {
      ...owning(record('keys_1', { isAcknowledged: false })),
      // A vi.fn would observe the rejection itself and hide a missing handler.
      acknowledgePurchase: () => Promise.reject(rejection('ERROR')),
    };
    expect(await onAndroid(plugin).sync()).toEqual({ status: 'synced', packs: ['keys_1'] });
  });

  it('returns the packs even if an acknowledge is never answered', async () => {
    const plugin = owning(record('keys_1', { isAcknowledged: false }));
    plugin.acknowledgePurchase.mockReturnValue(never());
    expect(await onAndroid(plugin).sync()).toEqual({ status: 'synced', packs: ['keys_1'] });
  });

  it('is not blocked by an earlier call that is never answered', async () => {
    const plugin = owning(record('keys_1'));
    plugin.getPurchases.mockReturnValueOnce(never());
    plugin.purchaseProduct.mockReturnValueOnce(never());
    const purchases = onAndroid(plugin);
    void purchases.sync();
    void purchases.buy('keys_3');
    expect(await purchases.sync()).toEqual({ status: 'synced', packs: ['keys_1'] });
    expect(await purchases.buy('keys_3')).toEqual({ status: 'purchased', packId: 'keys_3' });
  });

  it('discards a list requested before a purchase that succeeded meanwhile', async () => {
    const list = deferred<{ purchases: PurchaseRecord[] }>();
    const plugin = fakePlugin();
    plugin.getPurchases.mockReturnValueOnce(list.promise);
    const purchases = onAndroid(plugin);
    const syncing = purchases.sync();
    let progress = apply(freshProgress(), await purchases.buy('keys_3'));
    list.resolve({ purchases: [] });
    const outcome = await syncing;
    progress = apply(progress, outcome);
    expect(outcome).toEqual({ status: 'stale' });
    expect(progress.packs).toEqual(['keys_3']);
  });

  it('applies a list requested after a purchase, so a later refund takes the pack away', async () => {
    const purchases = onAndroid(fakePlugin());
    const bought = apply(freshProgress(), await purchases.buy('keys_3'));
    const outcome = await purchases.sync();
    expect(outcome).toEqual({ status: 'synced', packs: [] });
    expect(apply(bought, outcome).packs).toEqual([]);
  });

  it.each(['USER_CANCELED', 'PURCHASE_PENDING', 'NETWORK_ERROR'])(
    'keeps a list in flight when a purchase ends with %s',
    async (code) => {
      const list = deferred<{ purchases: PurchaseRecord[] }>();
      const plugin = rejectingBuy(code);
      plugin.getPurchases.mockReturnValueOnce(list.promise);
      const purchases = onAndroid(plugin);
      const syncing = purchases.sync();
      await purchases.buy('keys_3');
      list.resolve({ purchases: [record('keys_1')] });
      expect(await syncing).toEqual({ status: 'synced', packs: ['keys_1'] });
    },
  );

  it('keeps a list in flight when a purchase returns as not yet paid', async () => {
    const list = deferred<{ purchases: PurchaseRecord[] }>();
    const plugin = fakePlugin();
    plugin.getPurchases.mockReturnValueOnce(list.promise);
    plugin.purchaseProduct.mockResolvedValue(record('keys_3', { purchaseState: '2' }));
    const purchases = onAndroid(plugin);
    const syncing = purchases.sync();
    await purchases.buy('keys_3');
    list.resolve({ purchases: [] });
    expect(await syncing).toEqual({ status: 'synced', packs: [] });
  });
});

describe('without Google Play', () => {
  it('never calls the plugin and changes nothing', async () => {
    const plugin = fakePlugin();
    const purchases = createPurchases(plugin, () => false);
    const bought = await purchases.buy('keys_1');
    const synced = await purchases.sync();
    expect([bought, synced]).toEqual([{ status: 'unavailable' }, { status: 'unavailable' }]);
    expect(apply(paid, synced)).toEqual(paid);
    expect(plugin.purchaseProduct).not.toHaveBeenCalled();
    expect(plugin.getPurchases).not.toHaveBeenCalled();
    expect(plugin.acknowledgePurchase).not.toHaveBeenCalled();
  });

  it('treats a non-Android platform as unavailable by default', async () => {
    const plugin = fakePlugin();
    expect(await createPurchases(plugin).sync()).toEqual({ status: 'unavailable' });
    expect(plugin.getPurchases).not.toHaveBeenCalled();
  });
});

describe('on Android', () => {
  it('uses Play by default', async () => {
    const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    try {
      const plugin = owning(record('keys_1'));
      expect(await createPurchases(plugin).sync()).toEqual({ status: 'synced', packs: ['keys_1'] });
    } finally {
      platform.mockRestore();
    }
  });
});
