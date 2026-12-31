import type { HandrailKind, Theme } from '../content/themes';
import { CEILINGS, CLOUD_SHAPES, FLOORS, HORIZONS, LODES, paintFence } from './paintScenery';
import { css, jointColour, PALETTE } from './theme';
import { disc, fill, GOLDEN } from './utils/canvas';
import { mix } from './utils/colour';
import { glowStrength } from './utils/glow';
import { offsetRight, type Point, type TrackNode } from '../core';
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
import { RAIL, sleepersOf } from './utils/rail';
import { FAR_WALL_DP, SUPPORT_WIDTH_DP, type TrackBox } from './utils/trackLayer';
import { TRACK_WIDTH_PX, trackStroke } from './utils/trackStroke';
import { ARCH_END, archFrame, type PlaneId, type PlaneSpec } from './utils/planes';

// Painters draw in dp; the caller scales the context to the texture's pixels.
export type Paint = (ctx: CanvasRenderingContext2D) => void;

const CLOUDS: readonly (readonly [number, number, number])[] = [
  [0.12, 0.55, 1.2],
  [0.45, 0.3, 0.8],
  [0.78, 0.65, 1],
];
const FLAKES = 36;

const HAZE_DP = 220;

export const paintClouds =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    // a sky without clouds has no haze either: it would pale the dark of a cave towards white
    if (theme.clouds === 'none') return;
    const haze = ctx.createLinearGradient(0, height - HAZE_DP, 0, height);
    haze.addColorStop(0, css(theme.sky));
    haze.addColorStop(1, css(mix(theme.sky, PALETTE.surface, 0.5)));
    ctx.fillStyle = haze;
    ctx.fillRect(0, height - HAZE_DP, width, HAZE_DP);
    fill(ctx, mix(PALETTE.surface, theme.sky, 0.2));
    for (const [fx, fy, s] of CLOUDS) {
      for (const dx of [-width, 0, width]) CLOUD_SHAPES[theme.clouds](ctx, fx * width + dx, fy * height * 0.7, s);
    }
    if (!theme.snow) return;
    ctx.globalAlpha = 0.85;
    fill(ctx, PALETTE.surface);
    for (let i = 0; i < FLAKES; i += 1) {
      disc(ctx, ((i * GOLDEN) % 1) * width, ((i * GOLDEN * 7) % 1) * height, 1.2 + (i % 3) * 0.5);
    }
  };

const HIGH_CLOUDS: readonly (readonly [number, number, number])[] = [
  [0.1, 0.25, 1.3],
  [0.4, 0.62, 0.9],
  [0.62, 0.2, 1.1],
  [0.88, 0.7, 1],
];

export const paintHighClouds =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    fill(ctx, mix(PALETTE.surface, theme.sky, 0.2));
    for (const [fx, fy, s] of HIGH_CLOUDS) {
      for (const dx of [-width, 0, width]) CLOUD_SHAPES[theme.clouds](ctx, fx * width + dx, fy * height, s);
    }
  };

export const paintStage =
  (theme: Theme, width: number, height: number, horizon: number): Paint =>
  (ctx) => {
    if (theme.floor) FLOORS[theme.floor](ctx, theme, width, height, horizon);
    else {
      fill(ctx, mix(theme.ground, theme.hills, 0.5));
      ctx.fillRect(0, 0, width, horizon);
      fill(ctx, theme.ground);
      ctx.fillRect(0, horizon, width, height - horizon);
    }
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

const GLOW_STOPS = 8;

/** A round fade of `colour` filling a square of `size`, `peak` opaque in its middle. */
export const paintGlow =
  (colour: number, peak: number, size: number): Paint =>
  (ctx) => {
    const c = size / 2;
    const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
    for (let i = 0; i <= GLOW_STOPS; i += 1) {
      const r = i / GLOW_STOPS;
      const alpha = Math.round(peak * glowStrength(r) * 255);
      glow.addColorStop(r, `${css(colour)}${alpha.toString(16).padStart(2, '0')}`);
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  };

export const paintCeiling =
  (theme: Theme, width: number, height: number): Paint =>
  (ctx) => {
    if (theme.ceiling) CEILINGS[theme.ceiling](theme, width, height)(ctx);
  };

export const paintLode =
  (theme: Theme, width: number): Paint =>
  (ctx) => {
    if (theme.lode) LODES[theme.lode](theme, width)(ctx);
  };

const ARCH_CLOUD_SCALE = 1.35;

/** The stripes as a faint arch with a solid cloud over each end; its box is `archFrame`. */
export const paintSkyArch =
  (theme: Theme): Paint =>
  (ctx) => {
    const { skyArch, stripes = [] } = theme;
    if (!skyArch) return;
    const { radius, band, alpha } = skyArch;
    const { centre, ends } = archFrame(skyArch, stripes.length);
    ctx.globalAlpha = alpha;
    // a little wider than a band, so that no sky shows between neighbours
    ctx.lineWidth = band + 0.3;
    stripes.forEach((colour, i) => {
      ctx.strokeStyle = css(colour);
      ctx.beginPath();
      ctx.arc(centre.x, centre.y, radius - i * band, Math.PI + ARCH_END, Math.PI * 2 - ARCH_END);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    fill(ctx, mix(PALETTE.surface, theme.sky, 0.2));
    for (const { x, y } of ends) CLOUD_SHAPES[theme.clouds](ctx, x, y, ARCH_CLOUD_SCALE);
  };

const outlined = (ctx: CanvasRenderingContext2D, colour: number, path: () => void): void => {
  ctx.beginPath();
  path();
  fill(ctx, colour);
  ctx.fill();
  ctx.stroke();
};

// low enough that the outlined top stays inside the tower box; metres
const LOOP = { rise: 0.34, radius: 0.17, drop: 0.2 } as const;

/** The path of a handrail that starts at the top of a ladder rail, `m` dp to the metre. */
const HANDRAILS: Readonly<
  Record<HandrailKind, (ctx: CanvasRenderingContext2D, x: number, y: number, m: number) => void>
> = {
  loops: (ctx, x, y, m) => {
    const top = y - LOOP.rise * m;
    const radius = LOOP.radius * m;
    ctx.moveTo(x, y);
    ctx.lineTo(x, top);
    ctx.arc(x + radius, top, radius, Math.PI, Math.PI * 2);
    ctx.lineTo(x + radius * 2, top + LOOP.drop * m);
  },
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
    const rung = theme.rung ?? PALETTE.star;

    ctx.lineWidth = TOWER_OUTLINE_DP;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = css(PALETTE.ink);

    for (const x of far)
      outlined(ctx, farColour, () => {
        rect(x - TOWER.farWidth / 2, TOWER.railRise, x + TOWER.farWidth / 2, below);
      });
    outlined(ctx, rung, () => {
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
      line(a, y, b, y, 3, rung);
    }

    ctx.lineWidth = TOWER_OUTLINE_DP;
    ctx.strokeStyle = css(PALETTE.ink);
    outlined(ctx, theme.deck ?? PALETTE.wood, () => {
      rect(TOWER.platformLeft, TOWER.platformTop, TOWER.platformRight, TOWER.platformTop - TOWER.platformThickness);
    });
    if (!theme.handrail) return;
    ctx.lineCap = 'round';
    for (const x of rails) {
      for (const [width, colour] of [
        [railWidth + TOWER_OUTLINE_DP * 2, PALETTE.ink],
        [railWidth, theme.post],
      ] as const) {
        ctx.lineWidth = width;
        ctx.strokeStyle = css(colour);
        ctx.beginPath();
        HANDRAILS[theme.handrail](ctx, px(x), py(TOWER.platformTop), m);
        ctx.stroke();
      }
    }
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
// the most of a track's length its clamps may cover before a theme's narrow ones take over
const CLAMP_MAX_SHARE = 1 / 4;

type ToImage = (p: Point) => Point;

const trackContext = (ctx: CanvasRenderingContext2D, box: TrackBox, scale: number): ToImage => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return (p) => ({ x: (p.x - box.left) * scale, y: (box.top - p.y) * scale });
};

// the buffer at the end of a rail, dp from its last node along the rail and down
export const BUFFER = {
  post: { x: -10, y: -13, width: 9, height: 22, radius: 3 },
  mark: { x: -9, y: -7, width: 7, height: 5 },
  ink: 2.5,
};

// behind the rider, who therefore never looks as if passing through it
const paintBuffer = (ctx: CanvasRenderingContext2D, colour: number, end: TrackNode, at: ToImage): void => {
  const { x, y } = at(end);
  const { post, mark } = BUFFER;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-end.heading);
  ctx.lineWidth = BUFFER.ink;
  ctx.strokeStyle = css(PALETTE.ink);
  ctx.beginPath();
  ctx.roundRect(post.x, post.y, post.width, post.height, post.radius);
  fill(ctx, colour);
  ctx.fill();
  ctx.stroke();
  fill(ctx, PALETTE.surface);
  ctx.fillRect(mark.x, mark.y, mark.width, mark.height);
  ctx.restore();
};

// the post under a rail starts inside it, lower on a slope, where its uphill corner would otherwise show above
const railSupportDrop = (heading: number): number =>
  3 + (SUPPORT_WIDTH_DP / 2) * Math.min(2, Math.abs(Math.tan(heading)));

/** Painted in dp at the view scale, behind the rider: the support, and the darker far wall or the buffer of a rail. */
export const paintTrackBack =
  (theme: Theme, nodes: readonly TrackNode[], support: Support | undefined, box: TrackBox, scale: number): Paint =>
  (ctx) => {
    const at = trackContext(ctx, box, scale);
    if (support) {
      const x = at({ x: support.x, y: support.top }).x - SUPPORT_WIDTH_DP / 2;
      const lowest = theme.rail && nodes.find((n) => n.x === support.x && n.y === support.top);
      const top = at({ x: 0, y: support.top }).y + (lowest ? railSupportDrop(lowest.heading) : 0);
      const bottom = at({ x: 0, y: support.bottom }).y;
      ctx.lineWidth = TOWER_OUTLINE_DP;
      ctx.strokeStyle = css(PALETTE.ink);
      fill(ctx, theme.post);
      ctx.fillRect(x, top, SUPPORT_WIDTH_DP, bottom - top);
      ctx.strokeRect(x, top, SUPPORT_WIDTH_DP, bottom - top);
    }
    if (theme.rail) {
      const end = nodes.at(-1);
      if (end && nodes.length > 1) paintBuffer(ctx, theme.rail.buffer, end, at);
      return;
    }
    const hung = trackStroke(nodes, scale);
    strokePath(ctx, hung, TRACK_WIDTH_PX + TOWER_OUTLINE_DP * 2, PALETTE.ink, at, FAR_WALL_DP);
    strokePath(ctx, hung, TRACK_WIDTH_PX, theme.farWall ?? mix(theme.slide, PALETTE.ink, 0.35), at, FAR_WALL_DP);
  };

// neighbouring stripes overlap by this much, or the sky shows through the seam
const STRIPE_OVERLAP_DP = 0.35;

/** One rail whose top is the ride line, over its sleepers: nothing of it stands above that line. */
const paintRail = (
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  sleeper: number,
  nodes: readonly TrackNode[],
  scale: number,
  at: ToImage,
): void => {
  const { width, spots } = sleepersOf(nodes.map(at), scale);
  ctx.lineCap = 'butt';
  for (const { from, to, out } of spots) {
    for (const [line, colour, extra] of [
      [width + RAIL.sleeperInk * 2, PALETTE.ink, RAIL.sleeperInk],
      [width, sleeper, 0],
    ] as const) {
      ctx.lineWidth = line;
      ctx.strokeStyle = css(colour);
      ctx.beginPath();
      ctx.moveTo(from.x - out.x * extra, from.y - out.y * extra);
      ctx.lineTo(to.x + out.x * extra, to.y + out.y * extra);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'round';
  // both strokes share the middle line, half the outlined width under the ride line
  const hung = trackStroke(nodes, scale, RAIL.width);
  strokePath(ctx, hung, RAIL.width, PALETTE.ink, at);
  strokePath(ctx, hung, RAIL.core, theme.slide, at);
};

/** The near wall with its sheen or stripes and its joints, or the rail, in front of the rider. */
export const paintTrackFront =
  (theme: Theme, nodes: readonly TrackNode[], joints: readonly TrackNode[], box: TrackBox, scale: number): Paint =>
  (ctx) => {
    const at = trackContext(ctx, box, scale);
    if (theme.rail) {
      paintRail(ctx, theme, theme.rail.sleeper, nodes, scale, at);
      return;
    }
    const wall = theme.trackWidth ?? TRACK_WIDTH_PX;
    const hung = trackStroke(nodes, scale, wall);
    strokePath(ctx, hung, wall + TOWER_OUTLINE_DP * 2, PALETTE.ink, at);
    const { stripes } = theme;
    if (stripes) {
      const band = wall / stripes.length;
      ctx.lineCap = 'butt';
      stripes.forEach((colour, i) => {
        strokePath(ctx, offsetRight(nodes, ((i + 0.5) * band) / scale), band + STRIPE_OVERLAP_DP, colour, at);
      });
      ctx.lineCap = 'round';
    } else {
      strokePath(ctx, hung, wall, theme.slide, at);
      const sheen = mix(theme.slide, PALETTE.surface, 0.55);
      strokePath(ctx, hung, 2, sheen, at, { x: 0, y: -wall / 4 });
    }
    const length = (nodes.at(-1)?.distance ?? 0) * scale;
    const crowded = joints.length * (CLAMP_WIDTH_DP + TOWER_OUTLINE_DP * 2) > length * CLAMP_MAX_SHARE;
    const clamp = crowded ? (theme.narrowJoint ?? CLAMP_WIDTH_DP) : CLAMP_WIDTH_DP;
    for (const { x, y, heading } of joints) {
      const p = at({ x, y });
      const nx = Math.sin(heading);
      const ny = Math.cos(heading);
      const reach = [-CLAMP_OVERHANG_DP, wall + CLAMP_OVERHANG_DP];
      for (const [width, colour] of [
        [clamp + TOWER_OUTLINE_DP * 2, PALETTE.ink],
        [clamp, jointColour(theme)],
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
  const horizon = HORIZONS[theme.horizon];
  const painters: Readonly<Record<PlaneId, () => Paint>> = {
    clouds: () => paintClouds(theme, w, h),
    highClouds: () => paintHighClouds(theme, w, h),
    farHills: () => horizon.far(theme, w, h),
    nearHills: () => horizon.near(theme, w, h),
    fence: () => paintFence(theme, w, h),
    stage: () => paintStage(theme, w, h, aboveDp),
  };
  return painters[id]();
};
