import { PALETTE } from '../theme';
import type { Circle } from '../utils/riderPose';
import { oval, outlined, paintShape, pill, rounded, shape, type Extent } from './paint';

export interface Hat {
  readonly paint: (ctx: CanvasRenderingContext2D) => void;
  readonly extent?: Extent;
  /** What reaches beyond the head, for resting it on the ground. */
  readonly outline?: readonly Circle[];
  /** A hat that leaves the crown of the head bare, so the hair shows on top. */
  readonly open?: boolean;
  /** A hat narrower than the head: nothing of the face or the hair behind it is drawn above this line. */
  readonly brim?: number;
}

const STRAP = 0x174f96;
const GOLD = 0xffc21a;

const helmet: Hat = {
  outline: [
    [-96, -14, 17],
    [102, -14, 17],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-99 -12 A100 100 0 0 1 99 -12 Z', outlined(PALETTE.helmet));
    shape(ctx, 'M-6 -99 A100 100 0 0 1 32 -95 L46 -18 H8 Z', { fill: PALETTE.surface });
    shape(ctx, 'M-70 -48 A82 82 0 0 1 -34 -78', { stroke: PALETTE.helmetShine, width: 12 });
    paintShape(ctx, pill(-108, -26, 222, 24), outlined(PALETTE.helmetBand, 11));
  },
};

const cap: Hat = {
  extent: { right: 171, top: -128 },
  outline: [
    [-4, -114, 14],
    [154, -9, 15],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-102 -14 A102 104 0 0 1 96 -26 Z', outlined(0x1f6fd1));
    shape(ctx, 'M20 -34 Q104 -46 164 -16 Q168 0 150 0 Q90 -14 14 -8 Z', outlined(STRAP, 11));
    oval(ctx, -4, -114, 9, 9, outlined(STRAP, 9));
    oval(ctx, 26, -62, 17, 17, { fill: PALETTE.surface });
  },
};

const crown: Hat = {
  open: true,
  extent: { top: -149 },
  outline: [
    [-96, -124, 7],
    [0, -142, 7],
    [96, -124, 7],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-84 -34 L-96 -124 L-46 -84 L0 -142 L46 -84 L96 -124 L84 -34 Q0 -12 -84 -34 Z', outlined(GOLD));
    oval(ctx, 0, -60, 13, 13, outlined(PALETTE.helmet, 7));
    oval(ctx, -48, -58, 8, 8, outlined(0x4fb8ff, 6));
    oval(ctx, 48, -58, 8, 8, outlined(0x4fb8ff, 6));
  },
};

const explorerHat: Hat = {
  brim: -12,
  extent: { left: -159, right: 159, top: -129 },
  outline: [
    [-150, -32, 7],
    [150, -32, 7],
    [-55, -108, 10],
    [55, -108, 10],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-78 -30 Q-78 -122 -34 -122 Q0 -106 34 -122 Q78 -122 78 -30 Z', outlined(0xb98a4e));
    shape(ctx, 'M-78 -52 Q0 -34 78 -52 L78 -28 Q0 -10 -78 -28 Z', outlined(0x5a3b22, 8));
    shape(ctx, 'M-152 -34 Q-90 -14 0 -14 Q90 -14 152 -34 Q140 6 0 10 Q-140 6 -152 -34 Z', outlined(0xc99a5c, 12));
  },
};

const pompomHat: Hat = {
  extent: { top: -164, left: -116, right: 116 },
  outline: [
    [-4, -128, 36],
    [-92, -18, 24],
    [92, -18, 24],
  ],
  paint: (ctx) => {
    oval(ctx, -4, -128, 30, 30, outlined(PALETTE.surface, 11));
    shape(ctx, 'M-100 -20 A100 102 0 0 1 100 -20 Z', outlined(0x2fa7a0));
    shape(ctx, 'M-84 -62 L-56 -44 L-28 -62 L0 -44 L28 -62 L56 -44 L84 -62', { stroke: PALETTE.surface, width: 11 });
    paintShape(ctx, rounded(-110, -36, 220, 40, 18), outlined(PALETTE.surface, 11));
  },
};

const propellerCap: Hat = {
  extent: { top: -176, left: -114, right: 120 },
  outline: [
    [-96, -14, 17],
    [102, -14, 17],
    [-59, -146, 17],
    [0, -146, 17],
    [59, -146, 17],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-99 -12 A100 100 0 0 1 99 -12 Z', outlined(0x2a6fdb));
    shape(ctx, 'M-6 -99 A100 100 0 0 1 99 -12 H8 Z', { fill: PALETTE.helmet });
    shape(ctx, 'M-6 -99 L8 -12', { stroke: PALETTE.ink, width: 9 });
    paintShape(ctx, pill(-108, -26, 222, 24), outlined(GOLD, 11));
    shape(ctx, 'M0 -108 V-136', { stroke: PALETTE.ink, width: 20 });
    shape(ctx, 'M0 -108 V-136', { stroke: PALETTE.surface, width: 8 });
    oval(ctx, -34, -146, 38, 12, outlined(PALETTE.helmet, 9));
    oval(ctx, 34, -146, 38, 12, outlined(0x2a6fdb, 9));
    oval(ctx, 0, -146, 12, 12, outlined(GOLD, 9));
  },
};

const topHat: Hat = {
  brim: -30,
  extent: { top: -220, left: -126, right: 126 },
  outline: [
    [-52, -198, 18],
    [52, -198, 18],
    [-106, -30, 18],
    [106, -30, 18],
  ],
  paint: (ctx) => {
    paintShape(ctx, rounded(-64, -210, 128, 182, 12), outlined(0x2b2838));
    shape(ctx, 'M-64 -64 H64 V-24 H-64 Z', outlined(0xe8641e, 11));
    shape(ctx, 'M-38 -190 V-96', { stroke: 0x4b4760, width: 10 });
    oval(ctx, 0, -30, 118, 17, outlined(0x2b2838));
  },
};

const minerHelmet: Hat = {
  extent: { right: 134, top: -122 },
  outline: [
    [-96, -14, 17],
    [0, -96, 24],
    [110, -14, 17],
    [98, -59, 34],
  ],
  paint: (ctx) => {
    shape(ctx, 'M-99 -12 A100 100 0 0 1 99 -12 Z', outlined(GOLD));
    shape(ctx, 'M-22 -104 Q0 -116 22 -104 L20 -24 H-20 Z', outlined(0xf09a1a, 8));
    shape(ctx, 'M-74 -46 A82 82 0 0 1 -42 -76', { stroke: 0xfff0b8, width: 12 });
    paintShape(ctx, pill(-108, -26, 230, 24), outlined(0xf09a1a, 11));
    paintShape(ctx, rounded(56, -88, 34, 58, 8), outlined(0x4a5068, 10));
    oval(ctx, 98, -59, 27, 31, outlined(0xfffbe0, 11));
  },
};

export const HATS: Readonly<Record<string, Hat>> = {
  none: { open: true, paint: () => undefined },
  helmet,
  cap,
  crown,
  'explorer-hat': explorerHat,
  'pompom-hat': pompomHat,
  'propeller-cap': propellerCap,
  'top-hat': topHat,
  'miner-helmet': minerHelmet,
};
