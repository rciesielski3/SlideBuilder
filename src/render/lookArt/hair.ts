import { oval, outlined, shape, type Extent } from './paint';
import { PALETTE } from '../theme';

type Paint = (ctx: CanvasRenderingContext2D, colour: number) => void;

export interface Hairdo {
  /** Behind the face. */
  readonly back?: Paint;
  /** Behind the face under a hat that covers the crown: it starts below the brim. Left out when `back` already fits. */
  readonly tucked?: Paint;
  /** Over the crown, when the head is not covered. */
  readonly top?: Paint;
  /** The part that stays out from under a hat. */
  readonly fringe?: Paint;
  /** Hangs below the chin, so on the seated rider it is a layer of its own, behind the body. */
  readonly loose?: boolean;
  readonly extent?: Extent;
}

const hairOutline = (colour: number): ReturnType<typeof outlined> => outlined(colour, 12);

const short: Hairdo = {
  back: (ctx, c) => {
    shape(ctx, 'M-60 -78 Q-122 -30 -104 48 L-70 40 Z', hairOutline(c));
  },
  top: (ctx, c) => {
    shape(
      ctx,
      'M-100 20 Q-122 -70 -62 -100 Q-40 -128 -8 -112 Q34 -136 58 -104 Q108 -88 100 -22 L74 -44 L56 -20 L30 -46 L6 -20 L-22 -46 L-48 -18 L-70 -30 L-78 20 Z',
      hairOutline(c),
    );
  },
};

const long: Hairdo = {
  loose: true,
  extent: { left: -139, bottom: 190 },
  back: (ctx, c) => {
    shape(
      ctx,
      'M-60 -90 Q-132 -40 -124 60 Q-122 120 -132 168 Q-96 186 -60 166 Q-20 178 30 160 Q60 110 40 60 Z',
      hairOutline(c),
    );
  },
  tucked: (ctx, c) => {
    shape(
      ctx,
      'M-70 -10 Q-112 4 -118 60 Q-120 120 -130 168 Q-96 186 -60 166 Q-20 178 30 160 Q60 110 40 60 Z',
      hairOutline(c),
    );
  },
  top: (ctx, c) => {
    shape(
      ctx,
      'M-104 74 Q-134 -104 0 -114 Q106 -110 103 -16 Q62 -30 40 -70 Q0 -26 -56 -20 Q-74 20 -72 78 Q-88 86 -104 74 Z',
      hairOutline(c),
    );
  },
};

const ponytail: Hairdo = {
  loose: true,
  extent: { left: -185, bottom: 130 },
  back: (ctx, c) => {
    shape(ctx, 'M-84 -30 Q-170 -44 -172 34 Q-170 92 -128 104 Q-146 60 -120 34 Q-104 20 -90 22 Z', hairOutline(c));
  },
  tucked: (ctx, c) => {
    shape(ctx, 'M-84 -4 Q-164 -14 -168 56 Q-166 112 -124 122 Q-142 80 -116 54 Q-100 40 -88 42 Z', hairOutline(c));
  },
  top: (ctx, c) => {
    shape(
      ctx,
      'M-102 10 Q-116 -106 0 -112 Q104 -108 102 -18 Q56 -26 34 -66 Q-10 -20 -72 -22 Q-84 -8 -86 20 Z',
      hairOutline(c),
    );
    oval(ctx, -100, -18, 13, 13, outlined(PALETTE.helmet, 8));
  },
};

const emo: Hairdo = {
  extent: { left: -133, bottom: 90, top: -125 },
  back: (ctx, c) => {
    shape(ctx, 'M-66 -78 Q-126 -20 -122 64 L-104 58 L-100 84 L-64 60 Z', hairOutline(c));
  },
  tucked: (ctx, c) => {
    shape(ctx, 'M-70 -8 Q-112 8 -118 66 L-102 60 L-98 86 L-62 62 Z', hairOutline(c));
  },
  top: (ctx, c) => {
    shape(
      ctx,
      'M-102 48 Q-126 -96 -20 -118 Q84 -128 103 -34 Q104 8 92 40 L74 18 L60 46 L38 6 Q-2 -22 -52 -26 Q-74 6 -76 52 Z',
      hairOutline(c),
    );
  },
  fringe: (ctx, c) => {
    shape(ctx, 'M22 -14 H98 Q102 14 92 42 L76 20 L60 46 L42 14 Z', outlined(c, 11));
  },
};

const bald: Hairdo = {
  top: (ctx) => {
    shape(ctx, 'M-58 -62 A84 84 0 0 1 -20 -82', { stroke: 0xffe3cd, width: 13 });
  },
};

const knot = (ctx: CanvasRenderingContext2D, colour: number): void => {
  oval(ctx, -112, -62, 46, 46, hairOutline(colour));
};

const bun: Hairdo = {
  extent: { left: -166 },
  back: knot,
  // under a hat that covers the crown the bun sits low, at the nape
  tucked: (ctx, c) => {
    oval(ctx, -112, 26, 42, 42, hairOutline(c));
  },
  top: (ctx, c) => {
    shape(
      ctx,
      'M-102 10 Q-116 -106 0 -112 Q104 -108 102 -18 Q56 -26 34 -66 Q-10 -20 -72 -22 Q-84 -8 -86 20 Z',
      hairOutline(c),
    );
    knot(ctx, c);
    shape(ctx, 'M-128 -78 Q-100 -92 -90 -66 Q-92 -46 -112 -46', { stroke: PALETTE.ink, width: 8 });
    shape(ctx, 'M-90 -38 L-70 -62', { stroke: PALETTE.helmet, width: 15 });
  },
};

export const HAIRDOS: Readonly<Record<string, Hairdo>> = { bald, short, ponytail, long, emo, bun };
