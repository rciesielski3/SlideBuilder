import { Capacitor } from '@capacitor/core';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { addPack, freshProgress, isOwned, keysAvailable, replaceKnownPacks, type Progress } from '../core/progress';
import {
  createPurchases,
  type BuyOutcome,
  type PurchaseRecord,
  type PricesOutcome,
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
  getProducts: vi.fn<PurchasesPluginLike['getProducts']>(() => Promise.resolve({ products: [] })),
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

const TIMEOUT = 1000;
const GRACE = 5000;
const onAndroid = (plugin: PurchasesPluginLike): Purchases => createPurchases(plugin, () => true, TIMEOUT, GRACE);

const apply = (progress: Progress, outcome: BuyOutcome | SyncOutcome | PricesOutcome): Progress => {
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

  it('acknowledges a purchased pack found in the list that nobody acknowledged, without waiting for it', async () => {
    const plugin = owning(record('keys_3', { isAcknowledged: false }));
    plugin.acknowledgePurchase.mockReturnValue(never());
    expect(await onAndroid(plugin).sync()).toEqual({ status: 'synced', packs: ['keys_3'] });
    expect(plugin.acknowledgePurchase).toHaveBeenCalledExactlyOnceWith({ purchaseToken: 'token-keys_3' });
  });

  it('applies a list requested after a purchase, so a later refund takes the pack away', async () => {
    const purchases = onAndroid(fakePlugin());
    const bought = apply(freshProgress(), await purchases.buy('keys_3'));
    const outcome = await purchases.sync();
    expect(outcome).toEqual({ status: 'synced', packs: [] });
    expect(apply(bought, outcome).packs).toEqual([]);
  });
});

describe('queue', () => {
  it('runs a sync requested during a purchase after it and sees the new pack', async () => {
    const sheet = deferred<PurchaseRecord>();
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockReturnValueOnce(sheet.promise);
    plugin.getPurchases.mockResolvedValue({ purchases: [record('keys_3')] });
    const purchases = onAndroid(plugin);
    const buying = purchases.buy('keys_3');
    const syncing = purchases.sync();
    await Promise.resolve();
    expect(plugin.getPurchases).not.toHaveBeenCalled();
    sheet.resolve(record('keys_3'));
    expect(await buying).toEqual({ status: 'purchased', packId: 'keys_3' });
    expect(await syncing).toEqual({ status: 'synced', packs: ['keys_3'] });
    expect(plugin.getPurchases).toHaveBeenCalledTimes(1);
  });

  it('never interleaves buy, sync and prices', async () => {
    const log: string[] = [];
    const slow =
      <T>(name: string, value: T): (() => Promise<T>) =>
      async () => {
        log.push(`${name} start`);
        await new Promise((done) => setTimeout(done, 5));
        log.push(`${name} end`);
        return value;
      };
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockImplementation(slow('buy', record('keys_1')));
    plugin.getPurchases.mockImplementation(slow('sync', { purchases: [] }));
    plugin.getProducts.mockImplementation(slow('prices', { products: [] }));
    const purchases = onAndroid(plugin);
    await Promise.all([purchases.sync(), purchases.buy('keys_1'), purchases.prices(), purchases.sync()]);
    expect(log).toEqual([
      'sync start',
      'sync end',
      'buy start',
      'buy end',
      'prices start',
      'prices end',
      'sync start',
      'sync end',
    ]);
  });

  it('keeps running after a buy that failed or a plugin that throws synchronously', async () => {
    const plugin = fakePlugin();
    plugin.purchaseProduct.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    plugin.getPurchases.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const purchases = onAndroid(plugin);
    expect(await purchases.buy('keys_1')).toEqual({ status: 'failed' });
    expect(await purchases.sync()).toEqual({ status: 'unavailable' });
    expect(await purchases.buy('keys_1')).toEqual({ status: 'purchased', packId: 'keys_1' });
  });

  describe('with a plugin that never answers', () => {
    it('times out a hung sync as unavailable and still runs later calls', async () => {
      vi.useFakeTimers();
      try {
        const plugin = owning(record('keys_1'));
        plugin.getPurchases.mockReturnValueOnce(never());
        const purchases = onAndroid(plugin);
        const hung = purchases.sync();
        const next = purchases.sync();
        const buying = purchases.buy('keys_3');
        await vi.advanceTimersByTimeAsync(TIMEOUT);
        expect(await hung).toEqual({ status: 'unavailable' });
        expect(await next).toEqual({ status: 'synced', packs: ['keys_1'] });
        expect(await buying).toEqual({ status: 'purchased', packId: 'keys_3' });
      } finally {
        vi.useRealTimers();
      }
    });

    it('times out hung prices as unavailable and still runs later calls', async () => {
      vi.useFakeTimers();
      try {
        const plugin = owning(record('keys_1'));
        plugin.getProducts.mockReturnValueOnce(never());
        const purchases = onAndroid(plugin);
        const hung = purchases.prices();
        const next = purchases.sync();
        await vi.advanceTimersByTimeAsync(TIMEOUT);
        expect(await hung).toEqual({ status: 'unavailable' });
        expect(await next).toEqual({ status: 'synced', packs: ['keys_1'] });
      } finally {
        vi.useRealTimers();
      }
    });

    const hungBuy = (): {
      plugin: FakePlugin;
      purchases: Purchases;
      sheet: ReturnType<typeof deferred<PurchaseRecord>>;
    } => {
      const sheet = deferred<PurchaseRecord>();
      const plugin = owning(record('keys_1', { isAcknowledged: false }));
      plugin.purchaseProduct.mockReturnValueOnce(sheet.promise);
      return { plugin, purchases: onAndroid(plugin), sheet };
    };

    it('lets a buy go once a sync has waited for it for the grace period, then syncs and finds the pack', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases } = hungBuy();
        const buying = purchases.buy('keys_1');
        const syncing = purchases.sync();
        await vi.advanceTimersByTimeAsync(GRACE - 1);
        expect(plugin.getPurchases).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(await buying).toEqual({ status: 'pending' });
        expect(await syncing).toEqual({ status: 'synced', packs: ['keys_1'] });
        expect(plugin.acknowledgePurchase).toHaveBeenCalledExactlyOnceWith({ purchaseToken: 'token-keys_1' });
      } finally {
        vi.useRealTimers();
      }
    });

    it('lets a buy go for waiting prices as well, and runs the next buy afterwards', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases } = hungBuy();
        const first = purchases.buy('keys_1');
        const priced = purchases.prices();
        await vi.advanceTimersByTimeAsync(GRACE);
        expect(await first).toEqual({ status: 'pending' });
        expect(await priced).toEqual({ status: 'unavailable' });
        expect(plugin.getProducts).toHaveBeenCalledTimes(1);
        expect(await purchases.buy('keys_3')).toEqual({ status: 'purchased', packId: 'keys_3' });
      } finally {
        vi.useRealTimers();
      }
    });

    it('starts the grace period at the first waiting call and not again for later ones', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases } = hungBuy();
        const buying = purchases.buy('keys_1');
        void purchases.sync();
        await vi.advanceTimersByTimeAsync(GRACE - 1);
        void purchases.sync();
        await vi.advanceTimersByTimeAsync(1);
        expect(await buying).toEqual({ status: 'pending' });
        expect(plugin.getPurchases).toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps waiting for as long as the sheet is open and nothing asks', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases, sheet } = hungBuy();
        const buying = purchases.buy('keys_1');
        await vi.advanceTimersByTimeAsync(GRACE * 100);
        sheet.resolve(record('keys_1'));
        expect(await buying).toEqual({ status: 'purchased', packId: 'keys_1' });
        expect(plugin.getPurchases).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not let a buy go that answers within the grace period', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases, sheet } = hungBuy();
        const buying = purchases.buy('keys_1');
        const syncing = purchases.sync();
        await vi.advanceTimersByTimeAsync(GRACE - 1);
        sheet.resolve(record('keys_1'));
        expect(await buying).toEqual({ status: 'purchased', packId: 'keys_1' });
        expect(await syncing).toEqual({ status: 'synced', packs: ['keys_1'] });
        await vi.advanceTimersByTimeAsync(GRACE * 10);
        expect(plugin.getPurchases).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('drops the late answer of a buy that was let go and grants nothing from it', async () => {
      vi.useFakeTimers();
      try {
        const { plugin, purchases, sheet } = hungBuy();
        const buying = purchases.buy('keys_1');
        const syncing = purchases.sync();
        await vi.advanceTimersByTimeAsync(GRACE);
        expect(await buying).toEqual({ status: 'pending' });
        await syncing;
        sheet.resolve(record('keys_1', { isAcknowledged: false }));
        await vi.advanceTimersByTimeAsync(0);
        expect(await buying).toEqual({ status: 'pending' });
        expect(await purchases.sync()).toEqual({ status: 'synced', packs: ['keys_1'] });
        expect(plugin.purchaseProduct).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not time out a buy while the Play sheet is open', async () => {
      vi.useFakeTimers();
      try {
        const sheet = deferred<PurchaseRecord>();
        const plugin = fakePlugin();
        plugin.purchaseProduct.mockReturnValueOnce(sheet.promise);
        const buying = onAndroid(plugin).buy('keys_1');
        await vi.advanceTimersByTimeAsync(TIMEOUT * 100);
        sheet.resolve(record('keys_1'));
        expect(await buying).toEqual({ status: 'purchased', packId: 'keys_1' });
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('prices', () => {
  const product = (identifier: string, priceString: string): { identifier: string; priceString: string } => ({
    identifier,
    priceString,
  });

  it('asks Play once for the three packs as one-time products', async () => {
    const plugin = fakePlugin();
    await onAndroid(plugin).prices();
    expect(plugin.getProducts).toHaveBeenCalledExactlyOnceWith({
      productIdentifiers: ['keys_1', 'keys_3', 'keys_all'],
      productType: 'inapp',
    });
  });

  it('returns the price strings Play sends for every pack', async () => {
    const plugin = fakePlugin();
    plugin.getProducts.mockResolvedValue({
      products: [product('keys_1', '4,99 zl'), product('keys_3', '9,99 zl'), product('keys_all', '19,99 zl')],
    });
    expect(await onAndroid(plugin).prices()).toEqual({
      status: 'priced',
      prices: { keys_1: '4,99 zl', keys_3: '9,99 zl', keys_all: '19,99 zl' },
    });
  });

  it('leaves out a pack Play did not return', async () => {
    const plugin = fakePlugin();
    plugin.getProducts.mockResolvedValue({ products: [product('keys_3', '$9.99')] });
    expect(await onAndroid(plugin).prices()).toEqual({ status: 'priced', prices: { keys_3: '$9.99' } });
  });

  it('is unavailable for an empty list', async () => {
    expect(await onAndroid(fakePlugin()).prices()).toEqual({ status: 'unavailable' });
  });

  it('ignores products it does not sell and empty prices', async () => {
    const plugin = fakePlugin();
    plugin.getProducts.mockResolvedValue({
      products: [product('keys_99', '$1'), product('keys_1', ''), product('keys_3', '$9.99')],
    });
    expect(await onAndroid(plugin).prices()).toEqual({ status: 'priced', prices: { keys_3: '$9.99' } });
  });

  it('is unavailable when Play rejects', async () => {
    const plugin = fakePlugin();
    plugin.getProducts.mockRejectedValue(rejection('NETWORK_ERROR'));
    expect(await onAndroid(plugin).prices()).toEqual({ status: 'unavailable' });
  });

  it('is unavailable without calling the plugin outside Android', async () => {
    const plugin = fakePlugin();
    expect(await createPurchases(plugin, () => false).prices()).toEqual({ status: 'unavailable' });
    expect(await createPurchases(plugin).prices()).toEqual({ status: 'unavailable' });
    expect(plugin.getProducts).not.toHaveBeenCalled();
  });
});

describe('without Google Play', () => {
  it('never calls the plugin and changes nothing', async () => {
    const plugin = fakePlugin();
    const purchases = createPurchases(plugin, () => false);
    const bought = await purchases.buy('keys_1');
    const synced = await purchases.sync();
    expect([bought, synced]).toEqual([{ status: 'unavailable' }, { status: 'unavailable' }]);
    await purchases.prices();
    expect(apply(paid, synced)).toEqual(paid);
    expect(plugin.purchaseProduct).not.toHaveBeenCalled();
    expect(plugin.getPurchases).not.toHaveBeenCalled();
    expect(plugin.getProducts).not.toHaveBeenCalled();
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
