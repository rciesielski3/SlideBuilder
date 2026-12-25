import { levelContext, MAX_PIECES, PIECES, type LevelDef, type PieceKind, type WorldDef } from '../core';
import type { BuyOutcome, PricesOutcome, Purchases, SyncOutcome } from '../platform/purchases';
import type { Gfx } from './draw';
import { startFlow, type FlowState, type LevelSession } from './utils/flow';

const ALL = Object.keys(PIECES) as PieceKind[];

const level = (id: string, budget: number, pieces?: readonly PieceKind[]): LevelDef => ({
  id,
  name: id,
  budget,
  ...(pieces && { pieces }),
  stars: [{ type: 'finish' }, { type: 'minHops', value: 1 }, { type: 'minScore', value: 300 }],
  reference: [],
});

export const TEST_WORLD: WorldDef = {
  schemaVersion: 1,
  id: 'tw',
  order: 1,
  name: 'tw',
  theme: 'playground',
  pieces: ALL,
  unlock: { minStars: 0 },
  levels: [level('t1', MAX_PIECES), level('t2', 4, ['straight', 'curve-down']), level('t3', MAX_PIECES)],
};

export const testSession = (levelIndex = 0): LevelSession => {
  const def = TEST_WORLD.levels[levelIndex];
  if (!def) throw new Error('no such test level');
  return { ref: { worldId: TEST_WORLD.id, levelIndex }, level: def, context: levelContext(TEST_WORLD, def) };
};

export const initialFlow: FlowState = startFlow(testSession());

// every call a drawing function makes on a Graphics object, as [method, ...arguments]
export const recordCalls = (draw: (gfx: Gfx) => void): unknown[][] => {
  const calls: unknown[][] = [];
  const gfx: object = new Proxy(
    {},
    {
      get:
        (_target, name) =>
        (...args: unknown[]): object => {
          calls.push([name, ...args]);
          return gfx;
        },
    },
  );
  draw(gfx as Gfx);
  return calls;
};

export interface Pending<T> {
  readonly resolve: (value: T) => void;
}

export interface FakePurchases {
  readonly purchases: Purchases;
  /** The calls not yet answered, oldest first; answer one with `resolve`. */
  readonly sync: Pending<SyncOutcome>[];
  readonly prices: Pending<PricesOutcome>[];
  readonly buy: (Pending<BuyOutcome> & { readonly packId: string })[];
  /** Every call made, in order. */
  readonly log: string[];
}

// a Purchases whose every call waits until the test answers it
export const fakePurchases = (): FakePurchases => {
  const waiting = { sync: [], prices: [], buy: [], log: [] } as Pick<FakePurchases, 'sync' | 'prices' | 'buy' | 'log'>;
  return {
    ...waiting,
    purchases: {
      sync: (): Promise<SyncOutcome> => {
        waiting.log.push('sync');
        return new Promise((resolve) => waiting.sync.push({ resolve }));
      },
      prices: (): Promise<PricesOutcome> => {
        waiting.log.push('prices');
        return new Promise((resolve) => waiting.prices.push({ resolve }));
      },
      buy: (packId): Promise<BuyOutcome> => {
        waiting.log.push(`buy:${packId}`);
        return new Promise((resolve) => waiting.buy.push({ packId, resolve }));
      },
    },
  };
};
