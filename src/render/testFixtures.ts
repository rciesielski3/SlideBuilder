import { HAIR_COLOURS, SKINS, type SkinCatalogue } from '../content/skins';
import type { Cart } from '../content/themes';
import {
  levelContext,
  LOOK_SLOTS,
  MAX_PIECES,
  PIECES,
  type LevelContext,
  type LevelDef,
  type LookSlot,
  type PieceKind,
  type Pose,
  DEFAULT_LOOK,
  type WorldDef,
} from '../core';
import type { BuyOutcome, PricesOutcome, Purchases, SyncOutcome } from '../platform/purchases';
import type { Gfx } from './draw';
import { cartArt } from './lookArt/cart';
import { paintedSpots } from './lookArt/recordingContext';
import type { Paint } from './paintBackdrop';
import { headOutline, riderArt, RIDER_ART } from './riderArt';
import { startFlow, type FlowState, type LevelSession } from './utils/flow';
import { DRAW_ORDER, HEAD_UNIT, riderRadius, STANDING_UNIT, type Circle, type Figure } from './utils/riderPose';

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

const circlesAt = (pose: Pose, circles: readonly Circle[], unit: number): { x: number; y: number; r: number }[] =>
  circles.map(([x, y, r]) => ({
    x: pose.x + (x * Math.cos(pose.angle) + y * Math.sin(pose.angle)) * unit,
    y: pose.y + (x * Math.sin(pose.angle) - y * Math.cos(pose.angle)) * unit,
    r: r * unit,
  }));

const spotsOf = (paint: (ctx: CanvasRenderingContext2D) => void, down = 0): readonly Circle[] =>
  paintedSpots(paint).map(({ x, y, r }) => [x, y - down, r] as const);

let drawn: { parts: Map<string, readonly Circle[]>; heads: readonly Circle[]; standing: readonly Circle[] } | undefined;

// reading the drawings back is slow, and they are asked for at every frame
const drawings = (): NonNullable<typeof drawn> => {
  if (drawn) return drawn;
  const { standing } = riderArt(DEFAULT_LOOK);
  drawn = {
    parts: new Map(DRAW_ORDER.map((name) => [name, spotsOf(RIDER_ART[name].paint)])),
    heads: SKINS.filter((skin) => skin.slot === 'head').flatMap((skin) =>
      headOutline({ ...DEFAULT_LOOK, head: skin.id }),
    ),
    standing: spotsOf(standing.paint, standing.pivotY),
  };
  return drawn;
};

/** Circles around all the rider of a figure is drawn with, under any hat, in metres. */
export const riderSpots = (figure: Figure, scale: number): { x: number; y: number; r: number }[] => {
  const f = riderRadius(scale) / scale;
  const { parts, heads, standing } = drawings();
  if (figure.kind === 'standing') return circlesAt({ ...figure.at, angle: 0 }, standing, STANDING_UNIT * f);
  const grown = figure.kind === 'seated' ? (figure.landing?.headScale ?? 1) : 1;
  return DRAW_ORDER.flatMap((name) =>
    name === 'head'
      ? circlesAt(figure.parts.head, heads, HEAD_UNIT * f * grown)
      : circlesAt(figure.parts[name], parts.get(name) ?? [], STANDING_UNIT * f),
  );
};

/** The same for the cart of a figure and its lamp. */
export const cartSpots = (cart: Cart, pose: Pose, scale: number): { x: number; y: number; r: number }[] =>
  circlesAt(pose, spotsOf(cartArt(cart).paint), riderRadius(scale) / scale);
