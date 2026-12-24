import { PALETTE } from '../theme';
import { oval, outlined, paintShape, rounded, shape } from './paint';

export interface Top {
  readonly body: number;
  readonly sleeve: number;
  /** A sleeve that ends above the elbow leaves the forearm bare. */
  readonly short?: boolean;
  /** The pattern and neckline on the chest, seen only when the rider stands. */
  readonly pattern: (ctx: CanvasRenderingContext2D) => void;
}

const INK = PALETTE.ink;
const neckline = (ctx: CanvasRenderingContext2D): void => {
  shape(ctx, 'M-26 104 Q0 128 26 104', { stroke: INK, width: 9 });
};

const tshirt: Top = { body: PALETTE.torso, sleeve: PALETTE.arm, short: true, pattern: neckline };

const stripedTee: Top = {
  body: PALETTE.surface,
  sleeve: 0x2fa7a0,
  short: true,
  pattern: (ctx) => {
    ctx.lineCap = 'butt';
    for (const [y, half] of [
      [136, 70],
      [176, 68],
      [216, 66],
    ] as const) {
      shape(ctx, `M${String(-half)} ${String(y)} H${String(half)}`, { stroke: 0x2fa7a0, width: 19 });
    }
    ctx.lineCap = 'round';
    neckline(ctx);
  },
};

const hoodie: Top = {
  body: 0x7b4fc9,
  sleeve: 0x5f39a5,
  pattern: (ctx) => {
    shape(ctx, 'M-58 98 Q0 150 58 98 Q46 82 0 88 Q-46 82 -58 98 Z', outlined(0x5f39a5, 9));
    shape(ctx, 'M-14 128 V160 M14 128 V160', { stroke: PALETTE.surface, width: 7 });
    shape(ctx, 'M-40 236 L-28 190 H28 L40 236 Z', outlined(0x5f39a5, 8));
  },
};

const explorerJacket: Top = {
  body: 0x8a9a4b,
  sleeve: 0x6b7a36,
  pattern: (ctx) => {
    shape(ctx, 'M0 104 V244', { stroke: INK, width: 8 });
    shape(ctx, 'M-34 98 L0 134 L34 98', outlined(0xf3e3bd, 8));
    paintShape(ctx, rounded(-50, 146, 34, 30, 5), outlined(0x6b7a36, 7));
    paintShape(ctx, rounded(16, 146, 34, 30, 5), outlined(0x6b7a36, 7));
    shape(ctx, 'M-66 212 H66 V228 H-66 Z', { fill: 0x5a3b22 });
  },
};

const skiJacket: Top = {
  body: 0x1f9fd6,
  sleeve: 0x1f9fd6,
  pattern: (ctx) => {
    shape(ctx, 'M-68 158 L0 190 L68 158 V196 L0 228 L-68 196 Z', { fill: PALETTE.surface });
    shape(ctx, 'M-68 174 L0 206 L68 174', { stroke: PALETTE.helmet, width: 11 });
    shape(ctx, 'M0 116 V246', { stroke: INK, width: 7 });
    paintShape(ctx, rounded(-44, 92, 88, 28, 13), outlined(0x167aa6, 9));
  },
};

export const TOPS: Readonly<Record<string, Top>> = {
  tshirt,
  'striped-tee': stripedTee,
  hoodie,
  'explorer-jacket': explorerJacket,
  'ski-jacket': skiJacket,
};

const SLEEVE_END = { short: 172, long: 212 } as const;

/** An arm hanging at the side, as the Look screen shows the rider; the rides raise the arms instead. */
export const relaxedArm = (ctx: CanvasRenderingContext2D, side: number, { short, sleeve }: Top): void => {
  const end = short === true ? SLEEVE_END.short : SLEEVE_END.long;
  const limb = `M${String(54 * side)} 124 L${String(98 * side)} ${String(end)}`;
  shape(ctx, limb, { stroke: PALETTE.ink, width: 58 });
  if (short === true) {
    const forearm = `M${String(98 * side)} ${String(end)} L${String(108 * side)} 214`;
    shape(ctx, forearm, { stroke: PALETTE.ink, width: 42 });
    shape(ctx, forearm, { stroke: PALETTE.head, width: 22 });
  } else {
    oval(ctx, 106 * side, 232, 20, 20, outlined(PALETTE.head, 9));
  }
  shape(ctx, limb, { stroke: sleeve, width: 37 });
};
