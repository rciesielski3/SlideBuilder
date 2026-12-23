import type { Theme } from '../content/themes';
import { css, PALETTE } from './theme';
import { mix } from './utils/colour';
import type { Point, TrackNode } from '../core';
import {
  FLAG_HEIGHT_M,
  FLAG_OFFSET_M,
  FLAG_WIDTH_M,
  PROPS_PAD_M,
  SANDBOX_DEPTH_M,
  SANDBOX_WIDTH_M,
  type Support,
} from './utils/stageProps';
import { TOWER, TOWER_OUTLINE_DP, TOWER_REF_SCALE, type TowerBox } from './utils/tower';
import { FAR_WALL_DP, SUPPORT_WIDTH_DP, type TrackBox } from './utils/trackLayer';
import { TRACK_WIDTH_PX } from './utils/trackStroke';
import type { PlaneId, PlaneSpec } from './utils/planes';

// Painters draw in dp; the caller scales the context to the texture's pixels.
export type Paint = (ctx: CanvasRenderingContext2D) => void;

const TAU = Math.PI * 2;
const GOLDEN = 0.618033988749895;

const fill = (ctx: CanvasRenderingContext2D, colour: number): void => {
  ctx.fillStyle = css(colour);
};

const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
};

const CLOUDS: readonly (readonly [number, number, number])[] = [
  [0.12, 0.55, 1.2],
  [0.45, 0.3, 0.8],
  [0.78, 0.65, 1],
];
const FLAKES = 36;

const cloud = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void => {
  disc(ctx, x - 22 * s, y + 4 * s, 14 * s);
  disc(ctx, x, y - 4 * s, 20 * s);
  disc(ctx, x + 24 * s, y + 5 * s, 13 * s);
  ctx.fillRect(x - 22 * s, y + 4 * s, 46 * s, 14 * s);
};

const HAZE_DP = 220;

export const paintClouds =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    const haze = ctx.createLinearGradient(0, height - HAZE_DP, 0, height);
    haze.addColorStop(0, css(theme.sky));
    haze.addColorStop(1, css(mix(theme.sky, PALETTE.surface, 0.5)));
    ctx.fillStyle = haze;
    ctx.fillRect(0, height - HAZE_DP, width, HAZE_DP);
    fill(ctx, mix(PALETTE.surface, theme.sky, 0.2));
    for (const [fx, fy, s] of CLOUDS) {
      for (const dx of [-width, 0, width]) cloud(ctx, fx * width + dx, fy * height * 0.7, s);
    }
    if (!theme.snow) return;
    ctx.globalAlpha = 0.85;
    fill(ctx, PALETTE.surface);
    for (let i = 0; i < FLAKES; i += 1) {
      disc(ctx, ((i * GOLDEN) % 1) * width, ((i * GOLDEN * 7) % 1) * height, 1.2 + (i % 3) * 0.5);
    }
  };

export const paintHills =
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

const FENCE_SPACING = 24;

const roundTree = (ctx: CanvasRenderingContext2D, theme: Theme, x: number, base: number, s: number): void => {
  fill(ctx, mix(PALETTE.muted, theme.sky, 0.5));
  ctx.fillRect(x - 4 * s, base - 34 * s, 8 * s, 34 * s);
  const leaves = mix(theme.ground, theme.sky, 0.5);
  fill(ctx, leaves);
  disc(ctx, x, base - 56 * s, 28 * s);
  disc(ctx, x - 20 * s, base - 42 * s, 17 * s);
  disc(ctx, x + 20 * s, base - 42 * s, 17 * s);
  fill(ctx, mix(leaves, PALETTE.surface, 0.3));
  disc(ctx, x - 8 * s, base - 64 * s, 12 * s);
};

const pineTree = (ctx: CanvasRenderingContext2D, theme: Theme, x: number, base: number, s: number): void => {
  fill(ctx, mix(PALETTE.muted, theme.sky, 0.5));
  ctx.fillRect(x - 3 * s, base - 14 * s, 6 * s, 14 * s);
  fill(ctx, mix(theme.post, theme.sky, 0.6));
  for (const [lift, half] of [
    [10, 26],
    [36, 20],
    [60, 14],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x - half * s, base - lift * s);
    ctx.lineTo(x, base - (lift + 36) * s);
    ctx.lineTo(x + half * s, base - lift * s);
    ctx.fill();
  }
};

const TREE_SPOTS: readonly (readonly [number, number])[] = [
  [0.2, 1],
  [0.7, 0.8],
];

export const paintFence =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    const tree = theme.trees === 'pine' ? pineTree : roundTree;
    for (const [fx, s] of TREE_SPOTS) tree(ctx, theme, fx * width, height, s);
    ctx.globalAlpha = 0.55;
    fill(ctx, mix(PALETTE.surface, theme.hills, 0.35));
    ctx.fillRect(0, height - 26, width, 3);
    ctx.fillRect(0, height - 14, width, 3);
    for (let x = 4; x < width; x += FENCE_SPACING) {
      ctx.beginPath();
      ctx.roundRect(x, height - 32, 8, 32, 3);
      ctx.fill();
    }
  };

export const paintStage =
  (theme: Theme, width: number, height: number, horizon: number): Paint =>
  (ctx) => {
    fill(ctx, mix(theme.ground, theme.hills, 0.5));
    ctx.fillRect(0, 0, width, horizon);
    fill(ctx, theme.ground);
    ctx.fillRect(0, horizon, width, height - horizon);
    fill(ctx, PALETTE.ink);
    ctx.fillRect(0, horizon - 1.5, width, 3);
  };

export const paintSun =
  (theme: Theme, size: number): Paint =>
  (ctx) => {
    const c = size / 2;
    ctx.globalAlpha = 0.35;
    fill(ctx, theme.sun);
    disc(ctx, c, c, c);
    ctx.globalAlpha = 1;
    disc(ctx, c, c, c * 0.62);
  };

const outlined = (ctx: CanvasRenderingContext2D, colour: number, path: () => void): void => {
  ctx.beginPath();
  path();
  fill(ctx, colour);
  ctx.fill();
  ctx.stroke();
};

export const paintTower =
  (theme: Theme, box: TowerBox): Paint =>
  (ctx) => {
    const m = TOWER_REF_SCALE;
    const px = (x: number): number => (x - box.left) * m;
    const py = (y: number): number => (box.top - y) * m;
    const rect = (x0: number, y0: number, x1: number, y1: number): void => {
      ctx.rect(px(x0), py(y0), (x1 - x0) * m, (y0 - y1) * m);
    };
    const below = box.top - box.height - 2;
    const near = [TOWER.nearLeftX, TOWER.nearRightX];
    const far = near.map((x) => x + TOWER.farShift);
    const farColour = mix(theme.post, PALETTE.ink, 0.35);

    ctx.lineWidth = TOWER_OUTLINE_DP;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = css(PALETTE.ink);

    for (const x of far)
      outlined(ctx, farColour, () => {
        rect(x - TOWER.farWidth / 2, TOWER.railRise, x + TOWER.farWidth / 2, below);
      });
    outlined(ctx, PALETTE.star, () => {
      rect(
        (far[0] ?? 0) - TOWER.farWidth / 2,
        TOWER.railRise,
        (far[1] ?? 0) + TOWER.farWidth / 2,
        TOWER.railRise - TOWER.railHeight,
      );
    });
    for (const x of near)
      outlined(ctx, theme.post, () => {
        rect(x - TOWER.postWidth / 2, TOWER.platformTop, x + TOWER.postWidth / 2, below);
      });

    const rails = [TOWER.ladderTopX, TOWER.ladderTopX + TOWER.ladderGap];
    const lean = (x: number, y: number): number => x - TOWER.ladderSlope * (TOWER.platformTop - y);
    const line = (x0: number, y0: number, x1: number, y1: number, width: number, colour: number): void => {
      ctx.lineWidth = width;
      ctx.strokeStyle = css(colour);
      ctx.beginPath();
      ctx.moveTo(px(x0), py(y0));
      ctx.lineTo(px(x1), py(y1));
      ctx.stroke();
    };
    const bottom = box.top - box.height - 1;
    const railWidth = TOWER.postWidth * m;
    for (const x of rails)
      line(x, TOWER.platformTop, lean(x, bottom), bottom, railWidth + TOWER_OUTLINE_DP * 2, PALETTE.ink);
    for (const x of rails) line(x, TOWER.platformTop, lean(x, bottom), bottom, railWidth, theme.post);
    for (let y = TOWER.platformTop - TOWER.rungSpacing; y > bottom; y -= TOWER.rungSpacing) {
      const [a = 0, b = 0] = rails.map((x) => lean(x, y));
      line(a, y, b, y, 7, PALETTE.ink);
      line(a, y, b, y, 3, PALETTE.star);
    }

    ctx.lineWidth = TOWER_OUTLINE_DP;
    ctx.strokeStyle = css(PALETTE.ink);
    outlined(ctx, PALETTE.wood, () => {
      rect(TOWER.platformLeft, TOWER.platformTop, TOWER.platformRight, TOWER.platformTop - TOWER.platformThickness);
    });
  };

export const propsBox = (): { width: number; height: number } => ({
  width: (SANDBOX_WIDTH_M + FLAG_OFFSET_M + FLAG_WIDTH_M + PROPS_PAD_M * 2) * TOWER_REF_SCALE,
  height: (FLAG_HEIGHT_M + SANDBOX_DEPTH_M + PROPS_PAD_M * 2) * TOWER_REF_SCALE,
});

/** Sandbox lens with its flag; the ground line runs along the lens' top edge, PROPS_PAD_M + FLAG_HEIGHT_M from the top. */
export const paintProps =
  (theme: Theme): Paint =>
  (ctx) => {
    const m = TOWER_REF_SCALE;
    const x0 = PROPS_PAD_M * m;
    const x1 = x0 + SANDBOX_WIDTH_M * m;
    const y = (PROPS_PAD_M + FLAG_HEIGHT_M) * m;
    const depth = SANDBOX_DEPTH_M * m;
    ctx.lineWidth = TOWER_OUTLINE_DP;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = css(PALETTE.ink);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo((x0 + x1) / 2, y - 6, x1, y);
    ctx.quadraticCurveTo((x0 + x1) / 2, y + depth * 2 - 6, x0, y);
    fill(ctx, theme.pit);
    ctx.fill();
    ctx.stroke();

    const pole = x1 + FLAG_OFFSET_M * m;
    const top = PROPS_PAD_M * m;
    outlined(ctx, PALETTE.surface, () => {
      ctx.rect(pole - 2, top, 4, y - top);
    });
    outlined(ctx, PALETTE.go, () => {
      ctx.moveTo(pole + 2, top);
      ctx.lineTo(pole + FLAG_WIDTH_M * m, top);
      ctx.lineTo(pole + FLAG_WIDTH_M * m * 0.7, top + 7);
      ctx.lineTo(pole + FLAG_WIDTH_M * m, top + 14);
      ctx.lineTo(pole + 2, top + 14);
    });
  };

const strokePath = (
  ctx: CanvasRenderingContext2D,
  points: readonly Point[],
  width: number,
  colour: number,
  at: (p: Point) => Point,
  shift: Point = { x: 0, y: 0 },
): void => {
  ctx.lineWidth = width;
  ctx.strokeStyle = css(colour);
  ctx.beginPath();
  points.forEach((p, i) => {
    const { x, y } = at(p);
    if (i === 0) ctx.moveTo(x + shift.x, y + shift.y);
    else ctx.lineTo(x + shift.x, y + shift.y);
  });
  ctx.stroke();
};

const CLAMP_WIDTH_DP = 3;
const CLAMP_OVERHANG_DP = 1.5;

type ToImage = (p: Point) => Point;

const trackContext = (ctx: CanvasRenderingContext2D, box: TrackBox, scale: number): ToImage => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return (p) => ({ x: (p.x - box.left) * scale, y: (box.top - p.y) * scale });
};

/** Painted in dp at the view scale: the support and the darker far wall, behind the rider. */
export const paintTrackBack =
  (theme: Theme, hung: readonly Point[], support: Support | undefined, box: TrackBox, scale: number): Paint =>
  (ctx) => {
    const at = trackContext(ctx, box, scale);
    if (support) {
      const x = at({ x: support.x, y: support.top }).x - SUPPORT_WIDTH_DP / 2;
      const top = at({ x: 0, y: support.top }).y;
      const bottom = at({ x: 0, y: support.bottom }).y;
      ctx.lineWidth = TOWER_OUTLINE_DP;
      ctx.strokeStyle = css(PALETTE.ink);
      fill(ctx, theme.post);
      ctx.fillRect(x, top, SUPPORT_WIDTH_DP, bottom - top);
      ctx.strokeRect(x, top, SUPPORT_WIDTH_DP, bottom - top);
    }
    strokePath(ctx, hung, TRACK_WIDTH_PX + TOWER_OUTLINE_DP * 2, PALETTE.ink, at, FAR_WALL_DP);
    strokePath(ctx, hung, TRACK_WIDTH_PX, mix(theme.slide, PALETTE.ink, 0.35), at, FAR_WALL_DP);
  };

/** The near wall with its sheen and joints, in front of the rider. */
export const paintTrackFront =
  (theme: Theme, hung: readonly Point[], joints: readonly TrackNode[], box: TrackBox, scale: number): Paint =>
  (ctx) => {
    const at = trackContext(ctx, box, scale);
    strokePath(ctx, hung, TRACK_WIDTH_PX + TOWER_OUTLINE_DP * 2, PALETTE.ink, at);
    strokePath(ctx, hung, TRACK_WIDTH_PX, theme.slide, at);
    const sheen = mix(theme.slide, PALETTE.surface, 0.55);
    strokePath(ctx, hung, 2, sheen, at, { x: 0, y: -TRACK_WIDTH_PX / 4 });
    for (const { x, y, heading } of joints) {
      const p = at({ x, y });
      const nx = Math.sin(heading);
      const ny = Math.cos(heading);
      const reach = [-CLAMP_OVERHANG_DP, TRACK_WIDTH_PX + CLAMP_OVERHANG_DP];
      for (const [width, colour] of [
        [CLAMP_WIDTH_DP + TOWER_OUTLINE_DP * 2, PALETTE.ink],
        [CLAMP_WIDTH_DP, sheen],
      ] as const) {
        ctx.lineWidth = width;
        ctx.strokeStyle = css(colour);
        ctx.beginPath();
        ctx.moveTo(p.x + nx * (reach[0] ?? 0), p.y + ny * (reach[0] ?? 0));
        ctx.lineTo(p.x + nx * (reach[1] ?? 0), p.y + ny * (reach[1] ?? 0));
        ctx.stroke();
      }
    }
  };

/** One seamless tile of a background plane, `periodDp` wide. */
export const paintPlane = (theme: Theme, { id, periodDp: w, heightDp: h, aboveDp }: PlaneSpec): Paint => {
  const painters: Readonly<Record<PlaneId, () => Paint>> = {
    clouds: () => paintClouds(theme, w, h),
    farHills: () =>
      paintHills(mix(theme.hills, theme.sky, 0.55), w, h, [
        [1, 0.4],
        [3, 2],
      ]),
    nearHills: () =>
      paintHills(mix(theme.hills, theme.sky, 0.2), w, h, [
        [2, 3.5],
        [5, 1],
      ]),
    fence: () => paintFence(theme, w, h),
    stage: () => paintStage(theme, w, h, aboveDp),
  };
  return painters[id]();
};
