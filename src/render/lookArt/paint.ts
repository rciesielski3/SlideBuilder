import { css, PALETTE } from '../theme';

export interface Style {
  readonly fill?: number;
  readonly stroke?: number;
  readonly width?: number;
}

/** How far a drawing reaches beyond the face box, in art units; a side that is left out stays inside it. */
export interface Extent {
  readonly left?: number;
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
}

export const paintShape = (ctx: CanvasRenderingContext2D, path: Path2D, { fill, stroke, width }: Style): void => {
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

export const roundEnds = (ctx: CanvasRenderingContext2D): void => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
};

export const shape = (ctx: CanvasRenderingContext2D, d: string, style: Style): void => {
  paintShape(ctx, new Path2D(d), style);
};

export const oval = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  style: Style,
): void => {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  paintShape(ctx, path, style);
};

export const outlined = (fill: number, width = HEAD_OUTLINE): Style => ({ fill, stroke: PALETTE.ink, width });

export const HEAD_OUTLINE = 13;

// a path string, because Path2D.roundRect is missing from older Android WebViews
export const rounded = (x: number, y: number, width: number, height: number, r: number): Path2D => {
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

export const pill = (x: number, y: number, width: number, height: number): Path2D =>
  rounded(x, y, width, height, Math.min(width, height) / 2);

/** The union of the extents; the face box itself is the floor. */
export const reach = (base: Required<Extent>, ...extents: readonly (Extent | undefined)[]): Required<Extent> => ({
  left: Math.min(base.left, ...extents.map((e) => e?.left ?? base.left)),
  top: Math.min(base.top, ...extents.map((e) => e?.top ?? base.top)),
  right: Math.max(base.right, ...extents.map((e) => e?.right ?? base.right)),
  bottom: Math.max(base.bottom, ...extents.map((e) => e?.bottom ?? base.bottom)),
});
