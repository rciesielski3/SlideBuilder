import type { Paint } from './paintBackdrop';
import { css, PALETTE } from './theme';
import { mix } from './utils/colour';
import type { Point } from '../core';
import { DRAW_ORDER, type PartName, type Parts } from './utils/riderPose';

/** A box in art units; the pivot is (0, pivotY) and `unit` is the art unit in rider radii. */
export interface Art {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly unit: number;
  readonly pivotY: number;
  readonly paint: Paint;
}

export type ArtName = PartName | 'headSurprised' | 'standing';

const HEAD_UNIT = 0.185 / 100;
const STANDING_UNIT = 0.15 / 64;
const FEET_Y = 352;
const CAPSULE_OUTLINE = 0.047;
const HEAD_OUTLINE = 13;

interface Style {
  readonly fill?: number;
  readonly stroke?: number;
  readonly width?: number;
}

const paintShape = (ctx: CanvasRenderingContext2D, path: Path2D, { fill, stroke, width }: Style): void => {
  if (fill !== undefined) {
    ctx.fillStyle = css(fill);
    ctx.fill(path);
  }
  if (stroke !== undefined && width !== undefined) {
    ctx.strokeStyle = css(stroke);
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
};

const roundEnds = (ctx: CanvasRenderingContext2D): void => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
};

const shape = (ctx: CanvasRenderingContext2D, d: string, style: Style): void => {
  paintShape(ctx, new Path2D(d), style);
};

const oval = (ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, style: Style): void => {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  paintShape(ctx, path, style);
};

const outlined = (fill: number, width = HEAD_OUTLINE): Style => ({ fill, stroke: PALETTE.ink, width });

// a path string, because Path2D.roundRect is missing from older Android WebViews
const pill = (x: number, y: number, width: number, height: number): Path2D => {
  const r = Math.min(width, height) / 2;
  const arc = (toX: number, toY: number): string => `A${String(r)} ${String(r)} 0 0 1 ${String(toX)} ${String(toY)}`;
  return new Path2D(
    [
      `M${String(x)} ${String(y + r)}`,
      arc(x + r, y),
      `H${String(x + width - r)}`,
      arc(x + width, y + r),
      `V${String(y + height - r)}`,
      arc(x + width - r, y + height),
      `H${String(x + r)}`,
      arc(x, y + height - r),
      'Z',
    ].join(' '),
  );
};

const capsule = (width: number, height: number, colour: number): Art => {
  const pad = CAPSULE_OUTLINE;
  return {
    left: -width / 2 - pad,
    top: -height / 2 - pad,
    width: width + pad * 2,
    height: height + pad * 2,
    unit: 1,
    pivotY: 0,
    paint: (ctx): void => {
      paintShape(ctx, pill(-width / 2, -height / 2, width, height), outlined(colour, CAPSULE_OUTLINE));
    },
  };
};

const hairBack = (ctx: CanvasRenderingContext2D): void => {
  shape(ctx, 'M-60 -78 Q-122 -30 -104 48 L-70 40 Z', outlined(PALETTE.hair, 12));
};

const face = (ctx: CanvasRenderingContext2D, surprised: boolean): void => {
  const eyeHeight = surprised ? 23 : 18;
  oval(ctx, 0, 0, 100, 100, outlined(PALETTE.head));
  oval(ctx, 14, 26, 13, eyeHeight, { fill: PALETTE.ink });
  oval(ctx, 66, 26, 12, eyeHeight, { fill: PALETTE.ink });
  oval(ctx, 18, 19, 5, 5, { fill: PALETTE.surface });
  oval(ctx, 70, 19, 5, 5, { fill: PALETTE.surface });
  if (surprised) {
    oval(ctx, 42, 68, 15, 19, { fill: PALETTE.ink });
  } else {
    shape(ctx, 'M4 56 Q42 62 78 54 Q72 90 40 90 Q10 88 4 56 Z', outlined(PALETTE.ink, 6));
    shape(ctx, 'M22 80 Q40 68 60 79 Q50 88 40 87 Q28 87 22 80 Z', { fill: PALETTE.tongue });
  }
  ctx.globalAlpha = 0.7;
  oval(ctx, -22, 52, 12, 12, { fill: PALETTE.cheek });
  ctx.globalAlpha = 1;
};

const helmet = (ctx: CanvasRenderingContext2D): void => {
  shape(ctx, 'M-99 -12 A100 100 0 0 1 99 -12 Z', outlined(PALETTE.helmet));
  shape(ctx, 'M-6 -99 A100 100 0 0 1 32 -95 L46 -18 H8 Z', { fill: PALETTE.surface });
  shape(ctx, 'M-70 -48 A82 82 0 0 1 -34 -78', { stroke: PALETTE.helmetShine, width: 12 });
  paintShape(ctx, pill(-108, -26, 222, 24), outlined(PALETTE.helmetBand, 11));
};

const head = (surprised: boolean): Art => ({
  left: -130,
  top: -120,
  width: 260,
  height: 240,
  unit: HEAD_UNIT,
  pivotY: 0,
  paint: (ctx): void => {
    roundEnds(ctx);
    hairBack(ctx);
    face(ctx, surprised);
    helmet(ctx);
  },
});

const legs = (ctx: CanvasRenderingContext2D): void => {
  for (const side of [-1, 1]) {
    const x = 32 * side;
    ctx.lineCap = 'butt';
    shape(ctx, `M${String(x)} 246 V328`, { stroke: PALETTE.ink, width: 66 });
    shape(ctx, `M${String(x)} 240 V326`, { stroke: PALETTE.legs, width: 42 });
    roundEnds(ctx);
    shape(ctx, `M${String(x - 32)} 352 q0 -30 32 -30 h10 q32 4 32 30 Z`, outlined(PALETTE.surface, 10));
  }
};

const raisedArm = (ctx: CanvasRenderingContext2D, side: number): void => {
  const at = (x: number): string => String(x * side);
  const limb = `M${at(56)} 122 Q${at(120)} 108 ${at(134)} 34`;
  shape(ctx, limb, { stroke: PALETTE.ink, width: 58 });
  oval(ctx, 137 * side, 12, 20, 20, outlined(PALETTE.head, 9));
  shape(ctx, limb, { stroke: PALETTE.arm, width: 37 });
};

const standing: Art = {
  left: -175,
  top: -135,
  width: 350,
  height: FEET_Y + 18 + 135,
  unit: STANDING_UNIT,
  pivotY: FEET_Y,
  paint: (ctx): void => {
    roundEnds(ctx);
    hairBack(ctx);
    legs(ctx);
    raisedArm(ctx, -1);
    raisedArm(ctx, 1);
    shape(ctx, 'M-52 96 H52 Q76 100 74 140 L68 246 H-68 L-74 140 Q-76 100 -52 96 Z', outlined(PALETTE.torso));
    shape(ctx, 'M-26 104 Q0 128 26 104', { stroke: PALETTE.ink, width: 9 });
    face(ctx, false);
    helmet(ctx);
  },
};

export const RIDER_ART: Readonly<Record<ArtName, Art>> = {
  arm2: capsule(0.1, 0.36, mix(PALETTE.arm, PALETTE.shade, 0.25)),
  leg: capsule(0.15, 0.44, PALETTE.legs),
  torso: capsule(0.25, 0.42, PALETTE.torso),
  arm: capsule(0.11, 0.36, PALETTE.arm),
  head: head(false),
  headSurprised: head(true),
  standing,
};

/** Paints a seated or ragdoll figure in place, each part turned about its pivot; `radius` is the rider's size in dp. */
export const paintFigure = (
  ctx: CanvasRenderingContext2D,
  parts: Parts,
  toScreen: (p: Point) => Point,
  radius: number,
): void => {
  for (const name of DRAW_ORDER) {
    const art = RIDER_ART[name];
    const pose = parts[name];
    const at = toScreen(pose);
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(-pose.angle);
    ctx.scale(art.unit * radius, art.unit * radius);
    ctx.translate(0, -art.pivotY);
    art.paint(ctx);
    ctx.restore();
  }
};
