import type { Cart } from '../../content/themes';
import { PALETTE } from '../theme';
import type { Art } from '../riderArt';
import { oval, paintShape, rounded, shape } from './paint';

const WHEEL = { x: 0.25, radius: 0.085, iron: 0x2b2838, rim: 0xc3cbe0, hub: 0xc65a2e } as const;
const LAMP = { halo: 0x8a7a66, glass: 0xffe27a } as const;
const PATCH = 0x8d96ad;
const RIVET = 0xe9eefb;
const GRAIN = 0x5a3b22;
const CRACK = 0x2b1a10;

const wheel = (ctx: CanvasRenderingContext2D, x: number): void => {
  const { radius, iron, rim, hub } = WHEEL;
  oval(ctx, x, -radius, radius, radius, { fill: iron, stroke: PALETTE.ink, width: 0.026 });
  oval(ctx, x, -radius, 0.058, 0.058, { stroke: rim, width: 0.022 });
  oval(ctx, x, -radius, 0.02, 0.02, { fill: hub });
};

const paint = ({ body, plank, strap }: Cart, ctx: CanvasRenderingContext2D): void => {
  const box = new Path2D('M-0.45 -0.41 L-0.2 -0.40 L-0.17 -0.37 L-0.13 -0.41 L0.46 -0.43 L0.35 -0.12 L-0.36 -0.11 Z');
  paintShape(ctx, box, { fill: body });
  ctx.save();
  ctx.clip(box);
  shape(ctx, 'M-0.5 -0.31 L0.5 -0.33 L0.5 -0.22 L-0.5 -0.215 Z', { fill: plank });
  shape(ctx, 'M-0.5 -0.31 L0.5 -0.335 M-0.5 -0.215 L0.5 -0.22', { stroke: GRAIN, width: 0.014 });
  shape(ctx, 'M-0.22 -0.45 L-0.19 -0.08 M0.22 -0.46 L0.18 -0.08', { stroke: strap, width: 0.07 });
  ctx.restore();
  paintShape(ctx, box, { stroke: PALETTE.ink, width: 0.03 });
  shape(ctx, 'M0.01 -0.3 L0.14 -0.32 L0.15 -0.18 L0.02 -0.17 Z', { fill: PATCH, stroke: PALETTE.ink, width: 0.018 });
  for (const [x, y] of [
    [0.035, -0.285],
    [0.12, -0.3],
    [0.125, -0.2],
    [-0.213, -0.36],
    [-0.196, -0.16],
    [0.213, -0.37],
  ] as const)
    oval(ctx, x, y, 0.014, 0.014, { fill: RIVET });
  oval(ctx, 0.188, -0.15, 0.014, 0.014, { fill: CRACK });
  shape(ctx, 'M-0.35 -0.265 L-0.29 -0.253 L-0.255 -0.271', { stroke: CRACK, width: 0.012 });
  oval(ctx, -0.31, -0.17, 0.035, 0.022, { fill: WHEEL.hub });
  shape(ctx, 'M-0.38 -0.115 L0.37 -0.125', { stroke: PALETTE.ink, width: 0.05 });
  wheel(ctx, -WHEEL.x);
  wheel(ctx, WHEEL.x);
  oval(ctx, 0.5, -0.36, 0.11, 0.11, { fill: LAMP.halo });
  paintShape(ctx, rounded(0.445, -0.4, 0.09, 0.1, 0.02), { fill: LAMP.glass, stroke: PALETTE.ink, width: 0.022 });
};

/** The cart with its lamp, in rider radii, standing on the rail at y = 0 and facing +x. */
export const cartArt = (cart: Cart): Art => ({
  left: -0.49,
  top: -0.49,
  width: 1.12,
  height: 0.53,
  unit: 1,
  pivotY: 0,
  paint: (ctx): void => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    paint(cart, ctx);
  },
});
