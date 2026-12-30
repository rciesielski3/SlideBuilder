import { PALETTE } from '../theme';
import { oval, outlined, paintShape, rounded, shape } from './paint';

export interface Top {
  readonly body: number;
  readonly sleeve: number;
  /** A sleeve that ends above the elbow leaves the forearm bare. */
  readonly short?: boolean;
  /** The pattern and neckline on the chest, as the standing rider shows them. */
  readonly pattern: (ctx: CanvasRenderingContext2D) => void;
  /** The same seen from the side on the sliding rider: chest at +x, neck at -y, clipped to the torso by the caller. */
  readonly side: (ctx: CanvasRenderingContext2D) => void;
}

const INK = PALETTE.ink;
const neckline = (ctx: CanvasRenderingContext2D): void => {
  shape(ctx, 'M-26 104 Q0 128 26 104', { stroke: INK, width: 9 });
};

const tshirt: Top = {
  body: PALETTE.torso,
  sleeve: PALETTE.arm,
  short: true,
  pattern: neckline,
  side: (ctx) => {
    shape(ctx, 'M4 -92 Q24 -60 60 -66', { stroke: INK, width: 11 });
  },
};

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
  side: (ctx) => {
    for (const y of [-46, -6, 34, 74]) {
      shape(ctx, `M-60 ${String(y - 10)} H60 V${String(y + 10)} H-60 Z`, { fill: 0x2fa7a0 });
    }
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
  side: (ctx) => {
    shape(ctx, 'M-62 -96 H26 Q18 -40 -24 -36 Q-60 -34 -62 -50 Z', outlined(0x5f39a5, 10));
    shape(ctx, 'M38 -72 V-20', { stroke: PALETTE.surface, width: 10 });
    shape(ctx, 'M62 14 L20 30 L12 72 L62 76 Z', outlined(0x5f39a5, 10));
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
  side: (ctx) => {
    shape(ctx, 'M6 -100 L34 -50 L62 -76 V-100 Z', outlined(0xf3e3bd, 9));
    shape(ctx, 'M36 -48 V94', { stroke: INK, width: 9 });
    paintShape(ctx, rounded(-38, -4, 46, 36, 5), outlined(0x6b7a36, 9));
    shape(ctx, 'M-60 48 H60 V70 H-60 Z', { fill: 0x5a3b22 });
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
  side: (ctx) => {
    shape(ctx, 'M-60 -26 L60 10 V60 L-60 24 Z', { fill: PALETTE.surface });
    shape(ctx, 'M-60 -1 L60 35', { stroke: PALETTE.helmet, width: 14 });
    shape(ctx, 'M36 -90 V94', { stroke: INK, width: 8 });
    shape(ctx, 'M-14 -100 H62 V-68 H-14 Z', outlined(0x167aa6, 9));
  },
};

const flower = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, petal: number): void => {
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    oval(ctx, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, r * 0.62, r * 0.62, outlined(petal, 5));
  }
  oval(ctx, x, y, r * 0.5, r * 0.5, outlined(0xffd84d, 4));
};

const LEAF = 0xd9f27a;
const ORANGE = 0xff7a1a;

const hawaiian: Top = {
  body: 0x8ccf2f,
  sleeve: 0x8ccf2f,
  short: true,
  pattern: (ctx) => {
    shape(ctx, 'M0 138 V244', { stroke: 0xffd84d, width: 14 });
    flower(ctx, -40, 134, 12, PALETTE.surface);
    flower(ctx, 42, 168, 15, ORANGE);
    flower(ctx, -38, 206, 15, ORANGE);
    flower(ctx, 42, 224, 11, PALETTE.surface);
    shape(ctx, 'M-40 98 L0 140 L40 98 L22 92 L0 112 L-22 92 Z', outlined(LEAF, 8));
  },
  side: (ctx) => {
    shape(ctx, 'M36 -90 V94', { stroke: 0xffd84d, width: 12 });
    flower(ctx, -24, -50, 17, ORANGE);
    flower(ctx, 8, 20, 14, PALETTE.surface);
    flower(ctx, -30, 52, 16, ORANGE);
    shape(ctx, 'M6 -100 L34 -50 L62 -76 V-100 Z', outlined(LEAF, 9));
  },
};

const DENIM = 0x4f8fd6;

const dungarees: Top = {
  body: 0xd1483a,
  sleeve: 0xd1483a,
  pattern: (ctx) => {
    const straps = 'M-46 100 L-34 150 M46 100 L34 150';
    shape(ctx, straps, { stroke: INK, width: 26 });
    shape(ctx, straps, { stroke: DENIM, width: 13 });
    shape(ctx, 'M-46 146 H46 L52 196 H70 V246 H-70 V196 H-52 Z', outlined(DENIM, 9));
    paintShape(ctx, rounded(-24, 166, 48, 36, 6), outlined(0x3a74b8, 7));
    oval(ctx, -35, 152, 8, 8, outlined(0xffc21a, 5));
    oval(ctx, 35, 152, 8, 8, outlined(0xffc21a, 5));
    shape(ctx, 'M-24 100 Q0 124 24 100', { stroke: INK, width: 9 });
  },
  side: (ctx) => {
    shape(ctx, 'M-30 -100 L22 -52', { stroke: INK, width: 40 });
    shape(ctx, 'M-30 -100 L22 -52', { stroke: DENIM, width: 25 });
    shape(ctx, 'M70 -62 H2 Q-12 8 -70 14 V110 H70 Z', outlined(DENIM, 10));
    oval(ctx, 26, -48, 11, 11, outlined(0xffc21a, 6));
  },
};

export const TOPS: Readonly<Record<string, Top>> = {
  tshirt,
  'striped-tee': stripedTee,
  hoodie,
  'explorer-jacket': explorerJacket,
  'ski-jacket': skiJacket,
  'hawaiian-shirt': hawaiian,
  dungarees,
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
