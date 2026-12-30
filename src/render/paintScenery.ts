import type {
  BarrierKind,
  CeilingKind,
  CloudKind,
  FloorKind,
  HorizonKind,
  LodeKind,
  PropKind,
  Theme,
  TreeKind,
  TreeSpot,
} from '../content/themes';
import type { Paint } from './paintBackdrop';
import { CAVE, css, PALETTE } from './theme';
import { disc, fill, GOLDEN, TAU } from './utils/canvas';
import { mix } from './utils/colour';

const ellipse = (ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void => {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
};

type Point = readonly [number, number];

const polygon = (ctx: CanvasRenderingContext2D, points: readonly Point[]): void => {
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.fill();
};

type Shape = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => void;

export const CLOUD_SHAPES: Readonly<Record<CloudKind, Shape>> = {
  puffy: (ctx, x, y, s) => {
    disc(ctx, x - 22 * s, y + 4 * s, 14 * s);
    disc(ctx, x, y - 4 * s, 20 * s);
    disc(ctx, x + 24 * s, y + 5 * s, 13 * s);
    ctx.fillRect(x - 22 * s, y + 4 * s, 46 * s, 14 * s);
  },
  flat: (ctx, x, y, s) => {
    ellipse(ctx, x, y, 46 * s, 7 * s);
    ellipse(ctx, x + 26 * s, y - 7 * s, 26 * s, 6 * s);
  },
  none: () => undefined,
};

const paintHills =
  (colour: number, width: number, height: number, waves: readonly (readonly [number, number])[]): Paint =>
  (ctx) => {
    fill(ctx, colour);
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) {
      const bump = waves.reduce((sum, [k, phase], i) => sum + Math.sin((TAU * k * x) / width + phase) / (i + 1), 0);
      ctx.lineTo(x, height * (0.5 + 0.2 * bump));
    }
    ctx.lineTo(width, height);
    ctx.fill();
  };

// heights of the lake view in dp above the horizon; the near shore stays low so that the water shows
const LAKE = { crowns: 72, farBank: 66, water: 62, shore: 38 } as const;
const CROWN_WIDTH = 30;
const STREAKS: readonly (readonly [number, number, number])[] = [
  [0.08, 56, 46],
  [0.37, 44, 30],
  [0.66, 53, 38],
  [0.85, 42, 26],
];

const paintTreeLine =
  (colour: number, width: number, height: number): Paint =>
  (ctx) => {
    const base = height - LAKE.crowns;
    fill(ctx, colour);
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let i = 0; i * CROWN_WIDTH < width; i += 1) {
      const x = i * CROWN_WIDTH;
      const rise = 8 + 20 * ((i * GOLDEN) % 1);
      ctx.quadraticCurveTo(x + CROWN_WIDTH / 2, base - 2 * rise, x + CROWN_WIDTH, base);
    }
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fill();
  };

const paintLake =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    const water = mix(mix(PALETTE.sky, PALETTE.muted, 0.25), theme.sky, 0.2);
    const bank = (colour: number, above: number, swell: number, waves: number): void => {
      fill(ctx, colour);
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 8) {
        ctx.lineTo(x, height - above + swell * Math.sin((TAU * waves * x) / width));
      }
      ctx.lineTo(width, height);
      ctx.fill();
    };
    bank(mix(theme.hills, theme.sky, 0.35), LAKE.farBank, 3, 3);
    fill(ctx, water);
    ctx.fillRect(0, height - LAKE.water, width, LAKE.water - LAKE.shore);
    fill(ctx, mix(water, PALETTE.surface, 0.5));
    for (const [fx, above, length] of STREAKS) ctx.fillRect(fx * width, height - above, length, 2);
    bank(mix(theme.hills, theme.sky, 0.2), LAKE.shore - 2, 2, 4);
  };

// ridge of one tile as shares of its width and height; both ends meet at the same height so that tiles join
const RIDGE: readonly Point[] = [
  [0, 0.63],
  [0.083, 0.27],
  [0.16, 0.53],
  [0.264, 0.15],
  [0.361, 0.52],
  [0.472, 0.3],
  [0.569, 0.61],
  [0.68, 0.2],
  [0.778, 0.56],
  [0.875, 0.35],
  [0.958, 0.59],
  [1, 0.63],
];

const paintPeaks =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    const ridge = RIDGE.map(([fx, fy]): Point => [fx * width, fy * height]);
    const cap = mix(theme.ground, theme.sky, 0.08);
    fill(ctx, mix(theme.hills, theme.post, 0.22));
    polygon(ctx, [[0, height], ...ridge, [width, height]]);
    ridge.forEach(([x, y], i) => {
      const left = ridge[i - 1];
      const right = ridge[i + 1];
      if (!left || !right || left[1] <= y || right[1] <= y) return;
      const depth = 32 + (i % 3) * 4;
      const tip = (dx: number, dy: number): Point => [x + dx * depth, y + dy * depth];
      fill(ctx, mix(theme.hills, theme.post, 0.32));
      polygon(ctx, [[x, y], right, [right[0], height], [x - 10, height], [x - 6, y + 46]]);
      fill(ctx, cap);
      polygon(ctx, [tip(0, 0), tip(0.62, 1), tip(0.3, 0.78), [x + 4, y + depth + 4], tip(-0.2, 0.8), tip(-0.45, 0.9)]);
      fill(ctx, mix(cap, theme.sky, 0.35));
      polygon(ctx, [tip(0, 0), tip(0.62, 1), tip(0.3, 0.78), [x + 4, y + depth + 4], tip(0.05, 0.5)]);
    });
  };

const FOREST = { ridge: 0.43, swell: 3, spacing: 14, lowest: 16, taller: 12 } as const;

const paintForest =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    const ridge = (x: number): number => height * FOREST.ridge + FOREST.swell * Math.sin((TAU * 2 * x) / width + 0.6);
    const count = Math.round(width / FOREST.spacing);
    const step = width / count;
    fill(ctx, mix(theme.hills, theme.post, 0.38));
    for (let i = 0; i < count; i += 1) {
      const left = i * step + step * 0.1;
      const base = ridge(left + step * 0.4) + FOREST.swell;
      const rise = FOREST.lowest + FOREST.taller * ((i * GOLDEN) % 1);
      polygon(ctx, [
        [left, base],
        [left + step * 0.4, base - rise],
        [left + step * 0.8, base],
      ]);
    }
    fill(ctx, mix(theme.ground, theme.hills, 0.5));
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) ctx.lineTo(x, ridge(x));
    ctx.lineTo(width, height);
    ctx.fill();
  };

interface Bank {
  /** How far the lumps stand above the foot of the tile, in dp. */
  readonly rise: number;
  readonly radii: readonly number[];
  readonly shift: number;
}

const BANKS = {
  far: { rise: 62, radii: [44, 26, 58, 30, 40, 24, 52, 28, 36, 46], shift: 0 },
  near: { rise: 36, radii: [30, 18, 40, 22, 26, 34, 20, 32], shift: 17 },
  fence: { rise: 20, radii: [20, 14, 24, 16, 18, 22, 13, 21, 15, 19], shift: 9 },
} as const;

// one seamless tile of a bank of clouds
const bank = (
  ctx: CanvasRenderingContext2D,
  colour: number,
  width: number,
  height: number,
  { rise, radii, shift }: Bank,
): void => {
  fill(ctx, colour);
  const step = width / radii.length;
  radii.forEach((r, i) => {
    const x = (i + 0.5) * step + shift;
    for (const dx of [-width, 0, width]) disc(ctx, x + dx, height - rise + r * 0.35 * (i % 2), r);
  });
  ctx.fillRect(0, height - rise + 6, width, rise - 6);
};

const paintBank =
  (colour: number, width: number, height: number, shape: Bank): Paint =>
  (ctx) => {
    bank(ctx, colour, width, height, shape);
  };

/**
 * One seamless tile of rounded rock: a smooth edge through control points spread evenly across the tile, at `ys`,
 * closed along `base`.
 */
const rock = (ctx: CanvasRenderingContext2D, width: number, ys: readonly number[], base: number): void => {
  const step = width / ys.length;
  const y = (i: number): number => ys[(i + ys.length) % ys.length] ?? 0;
  const mid = (i: number): number => (y(i - 1) + y(i)) / 2;
  ctx.beginPath();
  ctx.moveTo(-step, base);
  ctx.lineTo(-step, mid(-1));
  for (let i = -1; i <= ys.length; i += 1) ctx.quadraticCurveTo((i + 0.5) * step, y(i), (i + 1) * step, mid(i + 1));
  ctx.lineTo(width + step, base);
  ctx.closePath();
};

// heights of the rocks in dp above the horizon
const CAVE_ROCKS = {
  far: [132, 112, 140, 108, 126, 104, 136, 116],
  near: [56, 34, 50, 30, 58, 36, 44],
  boulders: [32, 20, 30, 18, 34, 22, 28, 18],
} as const;

const paintRock =
  (colour: number, width: number, height: number, rises: readonly number[]): Paint =>
  (ctx) => {
    fill(ctx, colour);
    rock(
      ctx,
      width,
      rises.map((rise) => height - rise),
      height,
    );
    ctx.fill();
  };

// shards of one cluster: offset, height, half width and tilt in radians
const SHARDS = [
  [-9, 18, 5, -0.42],
  [10, 15, 4, 0.49],
  [0, 25, 6, 0],
] as const;

/** Calls `draw` for each shard of a cluster standing on (x, y), with `at` turning its own coordinates into the canvas'. */
const eachShard = (
  x: number,
  y: number,
  shards: readonly (readonly [number, number, number, number])[],
  draw: (at: (px: number, py: number) => Point, h: number, w: number) => void,
): void => {
  for (const [dx, h, w, tilt] of shards) {
    const at = (px: number, py: number): Point => [
      x + dx + px * Math.cos(tilt) - py * Math.sin(tilt),
      y + px * Math.sin(tilt) + py * Math.cos(tilt),
    ];
    draw(at, h, w);
  }
};

// a find is only a tint of the ground it lies in, so that it reads as rock and not as something to collect
const LODE_TINT = { crystal: 0.3, crystalShine: 0.25, ore: 0.35, oreShine: 0.3 } as const;
const tinted = (theme: Theme, part: keyof typeof LODE_TINT): number => mix(theme.ground, CAVE[part], LODE_TINT[part]);

const crystal = (ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, s: number): void => {
  const shards = SHARDS.map(([dx, h, w, tilt]) => [dx * s, h * s, w * s, tilt] as const);
  eachShard(x, y, shards, (at, h, w) => {
    fill(ctx, tinted(theme, 'crystal'));
    polygon(ctx, [at(-w, 0), at(-w, w - h), at(0, -h), at(w, w - h), at(w, 0)]);
    fill(ctx, tinted(theme, 'crystalShine'));
    polygon(ctx, [at(-w / 2, -3 * s), at(-w / 2, w - h), at(0, w - h), at(0, -3 * s)]);
  });
};

// taller and sharper than the finds in the ground: the boulders hide their feet, and a blunt tip alone reads as a roof
const WALL_SHARDS = [
  [-9, 30, 4.5, -0.5],
  [9, 27, 4, 0.55],
  [0, 40, 5.5, 0.12],
] as const;

// dim clusters on the back wall: across one tile as a share of its width, and the height of their feet above the horizon
const WALL_CRYSTALS: readonly (readonly [number, number])[] = [
  [0.09, 9],
  [0.3, 7],
  [0.52, 9],
  [0.71, 6],
  [0.9, 8],
];
// close enough to the wall that the flag still reads over them
const WALL_CRYSTAL = { tint: 0.18, shade: 0.09 } as const;

const LUMPS = [
  [0, 0, 9],
  [13, 4, 7],
  [-10, 6, 6],
] as const;

const lumps = (ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, s: number): void => {
  for (const [dx, dy, r] of LUMPS) {
    fill(ctx, tinted(theme, 'ore'));
    disc(ctx, x + dx * s, y + dy * s, r * s);
    fill(ctx, tinted(theme, 'oreShine'));
    disc(ctx, x + (dx - 2) * s, y + (dy - 3) * s, 2 * s);
  }
};

// across one tile of the lode: where as a share of its width, how deep in dp (a crystal's foot, an ore's middle), size.
// The build screen shows no more than a narrow strip of ground above the piece bar, so none may lie below it
const LODE_FINDS = [
  { paint: crystal, at: 0.05, depth: 14, size: 0.55 },
  { paint: lumps, at: 0.24, depth: 11.5, size: 0.6 },
  { paint: lumps, at: 0.6, depth: 6.5, size: 0.55 },
  { paint: crystal, at: 0.73, depth: 17.5, size: 0.6 },
] as const;

export const LODES: Readonly<Record<LodeKind, (theme: Theme, width: number) => Paint>> = {
  crystals: (theme, width) => (ctx) => {
    for (const { paint, at, depth, size } of LODE_FINDS) paint(ctx, theme, at * width, depth, size);
  },
};

// the lit edge and the shaded rock of a cave, the same on its roof and its floor
const rimColour = (theme: Theme): number => mix(theme.hills, PALETTE.surface, 0.35);
const shadeColour = (theme: Theme): number => mix(theme.ground, PALETTE.ink, 0.45);

/** The roof of a cave: dull rock only, because the goals and buttons of the top row lie over it. */
export const CEILINGS: Readonly<Record<CeilingKind, (theme: Theme, width: number, height: number) => Paint>> = {
  rock: (theme, width, height) => (ctx) => {
    const deep = [20, 40, 24, 34, 18, 42, 28, 36, 22].map((y) => (y * height) / 44);
    fill(ctx, shadeColour(theme));
    rock(ctx, width, deep, -4);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = css(rimColour(theme));
    ctx.stroke();
  },
};

type Band = (theme: Theme, width: number, height: number) => Paint;

interface Horizon {
  readonly far: Band;
  readonly near: Band;
  /** The sun's reflection, drawn apart from the tiles so that it stays under the sun; dp. */
  readonly reflection?: { readonly width: number; readonly height: number; readonly aboveDp: number };
}

export const HORIZONS: Readonly<Record<HorizonKind, Horizon>> = {
  hills: {
    far: (theme, width, height) =>
      paintHills(mix(theme.hills, theme.sky, 0.55), width, height, [
        [1, 0.4],
        [3, 2],
      ]),
    near: (theme, width, height) =>
      paintHills(mix(theme.hills, theme.sky, 0.2), width, height, [
        [2, 3.5],
        [5, 1],
      ]),
  },
  lake: {
    far: (theme, width, height) => paintTreeLine(mix(theme.hills, theme.sky, 0.45), width, height),
    near: paintLake,
    reflection: { width: 96, height: 16, aboveDp: 50 },
  },
  mountains: { far: paintPeaks, near: paintForest },
  cloudbanks: {
    far: (theme, width, height) => paintBank(mix(PALETTE.surface, theme.sky, 0.55), width, height, BANKS.far),
    near: (theme, width, height) => paintBank(mix(PALETTE.surface, theme.sky, 0.3), width, height, BANKS.near),
  },
  cavern: {
    far: (theme, width, height) => paintRock(theme.hills, width, height, CAVE_ROCKS.far),
    // the crystals stand on this wall: on the far one it would hide any that stay low enough for the top row of the HUD
    near: (theme, width, height) => (ctx) => {
      const wall = mix(theme.hills, theme.ground, 0.6);
      paintRock(wall, width, height, CAVE_ROCKS.near)(ctx);
      const body = mix(wall, CAVE.crystal, WALL_CRYSTAL.tint);
      const shade = mix(wall, CAVE.crystal, WALL_CRYSTAL.shade);
      for (const [at, rise] of WALL_CRYSTALS) {
        eachShard(at * width, height - rise, WALL_SHARDS, (to, h, w) => {
          fill(ctx, body);
          polygon(ctx, [to(-w, 0), to(-w, 2 * w - h), to(0, -h), to(w, 2 * w - h), to(w, 0)]);
          fill(ctx, shade);
          polygon(ctx, [to(0, 0), to(0, -h), to(w, 2 * w - h), to(w, 0)]);
        });
      }
    },
  },
};

// stones of the floor across one tile of the stage: centre, drop under the horizon and radius
const STONES: readonly (readonly [number, number, number])[] = [
  [6, 26, 9],
  [30, 42, 13],
  [52, 24, 7],
];

// across one tile of the stage: where a puff sits and its radius; their feet stay above the plain ground drawn below
const FLOOR_PUFFS: readonly (readonly [number, number])[] = [
  [4, 24],
  [40, 17.6],
];
const FLOOR_PUFF_DROP = 32;

type Floor = (ctx: CanvasRenderingContext2D, theme: Theme, width: number, height: number, horizon: number) => void;

export const FLOORS: Readonly<Record<FloorKind, Floor>> = {
  clouds: (ctx, theme, width, height, horizon) => {
    fill(ctx, theme.ground);
    ctx.fillRect(0, horizon, width, height - horizon);
    fill(ctx, mix(theme.ground, theme.sky, 0.4));
    for (const [x, r] of FLOOR_PUFFS) {
      for (const dx of [-width, 0, width]) disc(ctx, x + dx, horizon + FLOOR_PUFF_DROP, r);
    }
  },
  rock: (ctx, theme, width, height, horizon) => {
    fill(ctx, theme.ground);
    ctx.fillRect(0, horizon, width, height - horizon);
    fill(ctx, rimColour(theme));
    ctx.fillRect(0, horizon + 1.5, width, 2.5);
    fill(ctx, shadeColour(theme));
    for (const [x, drop, r] of STONES) {
      for (const dx of [-width, 0, width]) disc(ctx, x + dx, horizon + drop, r);
    }
  },
};

export const paintReflection =
  (theme: Theme, { width, height }: { readonly width: number; readonly height: number }): Paint =>
  (ctx) => {
    const x = width / 2;
    const y = height / 2;
    ctx.globalAlpha = 0.8;
    fill(ctx, mix(theme.sun, PALETTE.surface, 0.45));
    ellipse(ctx, x, y - 2, width * 0.46, 3);
    ellipse(ctx, x - 6, y + 3, width * 0.26, 1.5);
    ellipse(ctx, x + 8, y + 6, width * 0.14, 1);
  };

type Tree = (ctx: CanvasRenderingContext2D, theme: Theme, spot: TreeSpot, x: number, base: number) => void;

const trunk = (ctx: CanvasRenderingContext2D, theme: Theme): void => {
  fill(ctx, mix(PALETTE.muted, theme.sky, 0.5));
};

export const TREES: Readonly<Record<TreeKind, Tree>> = {
  round: (ctx, theme, { foliage, scale: s, shine }, x, base) => {
    trunk(ctx, theme);
    ctx.fillRect(x - 4 * s, base - 34 * s, 8 * s, 34 * s);
    const leaves = mix(foliage, theme.sky, 0.5);
    fill(ctx, leaves);
    disc(ctx, x, base - 56 * s, 28 * s);
    disc(ctx, x - 20 * s, base - 42 * s, 17 * s);
    disc(ctx, x + 20 * s, base - 42 * s, 17 * s);
    fill(ctx, mix(leaves, PALETTE.surface, 0.3 * shine));
    disc(ctx, x - 8 * s, base - 64 * s, 12 * s * shine);
  },
  pine: (ctx, theme, { foliage, scale: s }, x, base) => {
    trunk(ctx, theme);
    ctx.fillRect(x - 3 * s, base - 14 * s, 6 * s, 14 * s);
    const leaves = mix(foliage, theme.sky, 0.6);
    const tiers = [
      [10, 26],
      [36, 20],
      [60, 14],
    ] as const;
    fill(ctx, leaves);
    for (const [lift, half] of tiers) {
      polygon(ctx, [
        [x - half * s, base - lift * s],
        [x, base - (lift + 36) * s],
        [x + half * s, base - lift * s],
      ]);
    }
    fill(ctx, mix(leaves, PALETTE.surface, 0.85));
    for (const [lift, half] of tiers) {
      const [tipY, edge, dip] = [base - (lift + 36) * s, half * 0.55 * s, 20 * s];
      polygon(ctx, [
        [x, tipY],
        [x + edge, tipY + dip],
        [x + edge * 0.35, tipY + dip - 4 * s],
        [x, tipY + dip + 3 * s],
        [x - edge * 0.55, tipY + dip - 3 * s],
        [x - edge, tipY + dip],
      ]);
    }
  },
  poplar: (ctx, theme, { foliage, scale: s }, x, base) => {
    trunk(ctx, theme);
    ctx.fillRect(x - 3 * s, base - 16 * s, 6 * s, 16 * s);
    const leaves = mix(foliage, theme.sky, 0.45);
    fill(ctx, leaves);
    ellipse(ctx, x, base - 60 * s, 14 * s, 50 * s);
    fill(ctx, mix(leaves, PALETTE.surface, 0.3));
    ellipse(ctx, x - 4 * s, base - 76 * s, 4 * s, 18 * s);
  },
};

const PICKET_SPACING = 24;
// few and wide slats between posts, so that the fence does not shimmer while the camera moves
const SNOWFENCE = { pitch: 48, board: 6, boards: [0, 12, 24, 36], rise: 40, postRise: 44 } as const;
const HEDGE = { spacing: 16, radius: 10, lift: 24 } as const;

type Barrier = (ctx: CanvasRenderingContext2D, theme: Theme, width: number, height: number) => void;

export const BARRIERS: Readonly<Record<BarrierKind, Barrier>> = {
  picket: (ctx, theme, width, height) => {
    ctx.globalAlpha = 0.55;
    fill(ctx, mix(PALETTE.surface, theme.hills, 0.35));
    ctx.fillRect(0, height - 26, width, 3);
    ctx.fillRect(0, height - 14, width, 3);
    for (let x = 4; x < width; x += PICKET_SPACING) {
      ctx.beginPath();
      ctx.roundRect(x, height - 32, 8, 32, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
  hedge: (ctx, theme, width, height) => {
    const top = height - HEDGE.lift;
    fill(ctx, mix(mix(theme.hills, theme.ground, 0.5), theme.sky, 0.25));
    ctx.fillRect(0, top, width, HEDGE.lift);
    // the bumps on both tile edges are halves of one bump
    for (let x = 0; x <= width; x += HEDGE.spacing) disc(ctx, x, top, HEDGE.radius);
  },
  snowfence: (ctx, theme, width, height) => {
    const rail = mix(theme.post, theme.hills, 0.55);
    fill(ctx, rail);
    ctx.fillRect(0, height - 30, width, 3);
    ctx.fillRect(0, height - 20, width, 3);
    for (let x = 0; x < width; x += SNOWFENCE.pitch) {
      SNOWFENCE.boards.forEach((at, i) => {
        // the first board of each span is a post: a little taller and darker
        fill(ctx, i === 0 ? rail : mix(theme.post, theme.hills, 0.7));
        const rise = i === 0 ? SNOWFENCE.postRise : SNOWFENCE.rise;
        ctx.fillRect(x + at, height - rise, SNOWFENCE.board, rise);
      });
    }
    fill(ctx, theme.ground);
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, height - 16);
    for (let x = 0, i = 0; x < width; x += 30, i += 1) {
      ctx.quadraticCurveTo(x + 15, height - 22 - 6 * ((i * GOLDEN) % 1), x + 30, height - 16);
    }
    ctx.lineTo(width, height);
    ctx.fill();
  },
  cloudbank: (ctx, _theme, width, height) => {
    bank(ctx, PALETTE.surface, width, height, BANKS.fence);
  },
  boulders: (ctx, theme, width, height) => {
    paintRock(mix(theme.ground, PALETTE.ink, 0.3), width, height, CAVE_ROCKS.boulders)(ctx);
  },
};

// the strip of ground drawn over the foot of the plane hides this much of it
const COVERED_DP = 14;

interface Prop {
  readonly inFront: boolean;
  readonly paint: (ctx: CanvasRenderingContext2D, theme: Theme, x: number, height: number) => void;
}

export const PROPS: Readonly<Record<PropKind, Prop>> = {
  lamp: {
    inFront: false,
    paint: (ctx, theme, x, height) => {
      fill(ctx, mix(PALETTE.star, theme.sky, 0.65));
      disc(ctx, x, height - 44, 3.5);
      fill(ctx, mix(PALETTE.lockedLine, theme.sky, 0.55));
      ctx.fillRect(x - 1, height - 40, 2, 40);
      ctx.fillRect(x - 4, height - 41, 8, 2);
      ctx.beginPath();
      ctx.moveTo(x - 6, height - 47);
      ctx.lineTo(x, height - 51);
      ctx.lineTo(x + 6, height - 47);
      ctx.fill();
    },
  },
  bench: {
    inFront: true,
    paint: (ctx, theme, x, height) => {
      fill(ctx, mix(PALETTE.lockedLine, theme.sky, 0.3));
      ctx.fillRect(x - 17, height - 34, 3, 26);
      ctx.fillRect(x + 14, height - 34, 3, 26);
      fill(ctx, mix(theme.post, theme.sky, 0.5));
      ctx.fillRect(x - 21, height - 35, 42, 5);
      ctx.fillRect(x - 21, height - 28, 42, 4);
      ctx.fillRect(x - 23, height - 21, 46, 5);
    },
  },
  snowman: {
    inFront: true,
    paint: (ctx, theme, x, height) => {
      const foot = height - COVERED_DP + 1;
      const shade = mix(theme.sky, theme.post, 0.2);
      const snow = mix(theme.ground, theme.sky, 0.08);
      for (const [dy, r] of [
        [14, 15],
        [37, 11],
        [55, 8.5],
      ] as const) {
        fill(ctx, shade);
        disc(ctx, x, foot - dy, r);
        fill(ctx, snow);
        disc(ctx, x - r * 0.18, foot - dy - r * 0.12, r * 0.8);
      }
      fill(ctx, mix(PALETTE.muted, theme.sky, 0.3));
      disc(ctx, x - 3, foot - 57, 1.2);
      disc(ctx, x + 3, foot - 57, 1.2);
      fill(ctx, PALETTE.wood);
      polygon(ctx, [
        [x, foot - 55],
        [x + 11, foot - 53],
        [x, foot - 51],
      ]);
      fill(ctx, mix(PALETTE.danger, PALETTE.muted, 0.3));
      ctx.fillRect(x - 9, foot - 47, 18, 4);
      ctx.fillRect(x + 3, foot - 44, 4, 11);
      fill(ctx, mix(PALETTE.lockedLine, theme.sky, 0.3));
      polygon(ctx, [
        [x - 11, foot - 36],
        [x - 24, foot - 46],
        [x - 22, foot - 49],
        [x - 9, foot - 40],
      ]);
      polygon(ctx, [
        [x + 11, foot - 36],
        [x + 24, foot - 45],
        [x + 22, foot - 48],
        [x + 9, foot - 40],
      ]);
    },
  },
  sled: {
    inFront: true,
    paint: (ctx, theme, x, height) => {
      const foot = height - COVERED_DP + 1;
      const wood = mix(PALETTE.wood, theme.sky, 0.35);
      fill(ctx, mix(PALETTE.wood, PALETTE.muted, 0.45));
      ctx.fillRect(x - 24, foot - 3, 56, 3);
      ctx.beginPath();
      ctx.moveTo(x - 24, foot - 4);
      ctx.quadraticCurveTo(x - 42, foot - 4, x - 42, foot - 18);
      ctx.lineTo(x - 37, foot - 18);
      ctx.quadraticCurveTo(x - 36, foot - 3, x - 24, foot);
      ctx.fill();
      ctx.fillRect(x - 20, foot - 12, 3, 9);
      ctx.fillRect(x + 22, foot - 12, 3, 9);
      fill(ctx, wood);
      for (const rise of [12, 16, 20]) ctx.fillRect(x - 30, foot - rise, 62, 3);
    },
  },
};

/** The plane just behind the slide: trees and lamps behind the barrier, the rest in front of it. */
export const paintFence =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    for (const spot of theme.trees) TREES[spot.kind](ctx, theme, spot, spot.at * width, height);
    const props = (inFront: boolean): void => {
      for (const { kind, at } of theme.props)
        if (PROPS[kind].inFront === inFront) PROPS[kind].paint(ctx, theme, at * width, height);
    };
    props(false);
    BARRIERS[theme.barrier](ctx, theme, width, height);
    props(true);
  };
