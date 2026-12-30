import { HAIR_COLOURS, type SkinCatalogue } from '../content/skins';
import { WORLDS } from '../content/worlds';
import {
  levelContext,
  rideDraft,
  type DraftRun,
  LOOK_SLOTS,
  MAX_PIECES,
  PIECES,
  type LevelContext,
  type LevelDef,
  type LookSlot,
  type PieceKind,
  type WorldDef,
} from '../core';
import type { BuyOutcome, PricesOutcome, Purchases, SyncOutcome } from '../platform/purchases';
import type { Gfx } from './draw';
import type { Paint } from './paintBackdrop';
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

/** A catalogue with that many free things in each slot, named `<slot> 1`, `<slot> 2` and so on. */
export const syntheticCatalogue = (counts: Partial<Record<LookSlot, number>>): SkinCatalogue => ({
  skins: LOOK_SLOTS.flatMap((slot) =>
    Array.from({ length: counts[slot] ?? 0 }, (_, i) => ({
      id: `${slot}-${String(i + 1)}`,
      slot,
      free: true,
      name: { pl: `${slot} ${String(i + 1)}`, en: `${slot} ${String(i + 1)}` },
    })),
  ),
  hairColours: HAIR_COLOURS.map((c) => c.id),
});

/** The first test level ridden with half the gravity, from a gentle start with a push. */
export const lowGravityContext = (): LevelContext => {
  const { level } = testSession();
  return levelContext(
    { ...TEST_WORLD, physics: { gravityScale: 0.5 } },
    { ...level, start: { startHeadingDeg: -10, startSpeed: 4 } },
  );
};

export interface PaintCall {
  readonly name: string;
  readonly args: readonly number[];
  readonly fill: unknown;
  readonly stroke: unknown;
  readonly width: number;
  readonly cap: string;
  readonly alpha: number;
}

// every call a painter makes on a canvas context, with the style in force at that moment
export const paintCalls = (paint: Paint): PaintCall[] => {
  const out: PaintCall[] = [];
  const state = { fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', globalAlpha: 1 };
  const ctx = new Proxy(state, {
    get:
      (_t, name: string) =>
      (...args: number[]): { addColorStop: () => void } => {
        const { fillStyle: fill, strokeStyle: stroke, lineWidth: width, lineCap: cap, globalAlpha: alpha } = state;
        out.push({ name, args, fill, stroke, width, cap, alpha });
        return { addColorStop: (): void => undefined };
      },
  });
  paint(ctx as unknown as CanvasRenderingContext2D);
  return out;
};

// relative luminance and contrast of WCAG 2, of 0xrrggbb or '#rrggbb'
export const luminance = (colour: number | string): number => {
  const value = typeof colour === 'number' ? colour : Number.parseInt(colour.slice(1), 16);
  const channel = (shift: number): number => {
    const share = ((value >> shift) & 255) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
};

export const contrast = (a: number | string, b: number | string): number => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** A real ride on a level of the first world, ragdoll included; the tracks are the ones the level reports found. */
export const recordedRun = (levelIndex: number, pieces: readonly PieceKind[]): DraftRun => {
  const world = WORLDS.find((w) => w.id === 'w1');
  const level = world?.levels[levelIndex];
  const run = world && level && rideDraft({ pieces: [...pieces] }, levelContext(world, level));
  if (!run) throw new Error('no such ride');
  return run;
};

export const RECORDED = {
  hopAndFeet: [3, ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight']],
  twoHopsAndFeet: [3, ['curve-up', 'curve-down', 'bump', 'bump', 'curve-up']],
  feetNoHop: [0, ['curve-down', 'straight', 'straight']],
  fellWithHopAndStars: [3, ['straight', 'straight', 'curve-down', 'curve-up', 'bump', 'bump']],
  fellOneStar: [3, ['straight', 'curve-down', 'curve-down', 'straight']],
  flewOff: [0, ['curve-down', 'curve-down', 'curve-down']],
  flewOffAfterHop: [3, ['straight', 'bump', 'bump']],
  stalled: [1, ['curve-up', 'curve-up', 'curve-up', 'straight']],
} as const satisfies Record<string, readonly [number, readonly PieceKind[]]>;
