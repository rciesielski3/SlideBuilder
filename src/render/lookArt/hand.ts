import { PALETTE } from '../theme';
import { paintShape, shape } from './paint';

export interface HandAt {
  readonly x: number;
  readonly y: number;
  /** Turn from a hanging hand, clockwise on the canvas, in radians. */
  readonly turn: number;
  /** The side of a hanging hand the thumb is on: 1 towards +x. */
  readonly thumb: 1 | -1;
}

// a mitten hanging from the wrist with its thumb towards +x, about its own middle
// inside its ink, which reaches as far from the wrist as the lift of the rider counts on
const MITTEN = 'M -9 -16 Q -14 -9 -14 1 Q -13 13 0 14 Q 11 13 13 3 Q 19 1 18 -6 Q 17 -13 8 -16 Z';
const THUMB_CREASE = 'M 13 3 Q 8 0 9 -6';
// as wide on each side as the ink of the forearm and the sleeve
const RIM = 10;

// the points are turned here and not by the context, so that what is painted stays in the picture's own units
const placed = (d: string, { x, y, turn, thumb }: HandAt): string => {
  const round = (n: number): string => String(Math.round(n * 100) / 100 || 0);
  return d.replace(/(-?\d+) (-?\d+)/g, (_, dx: string, dy: string) => {
    const across = Number(dx) * thumb;
    const down = Number(dy);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    return `${round(x + across * cos - down * sin)} ${round(y + across * sin + down * cos)}`;
  });
};

/** The outline, to be painted before any skin of the limb, so that no ring shows round the wrist. */
export const handInk = (ctx: CanvasRenderingContext2D, at: HandAt): void => {
  paintShape(ctx, new Path2D(placed(MITTEN, at)), { fill: PALETTE.ink, stroke: PALETTE.ink, width: 2 * RIM });
};

export const handSkin = (ctx: CanvasRenderingContext2D, at: HandAt): void => {
  paintShape(ctx, new Path2D(placed(MITTEN, at)), { fill: PALETTE.head });
  shape(ctx, placed(THUMB_CREASE, at), { stroke: PALETTE.ink, width: 4 });
};
