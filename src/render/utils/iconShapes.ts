import type { Point } from '../../core';
import { PALETTE } from '../theme';

// a part without a colour takes the colour the icon is drawn in
export type ShapePart = (
  | { readonly kind: 'line'; readonly points: readonly Point[]; readonly width: number; readonly closed?: boolean }
  | { readonly kind: 'fill'; readonly points: readonly Point[] }
  | { readonly kind: 'dot'; readonly at: Point; readonly radius: number }
) & { readonly colour?: number };

export type Shape = readonly ShapePart[];

const STEPS = 12;
const DEGREES = Math.PI / 180;

const pt = (x: number, y: number): Point => ({ x, y });

const polyline = (coords: readonly [number, number][]): Point[] => coords.map(([x, y]) => pt(x, y));

const arc = (cx: number, cy: number, radius: number, from: number, to: number, steps = STEPS): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (from + ((to - from) * i) / steps) * DEGREES;
    return pt(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  });

const line = (points: readonly Point[], width: number, closed = false): ShapePart => ({
  kind: 'line',
  points,
  width,
  ...(closed && { closed }),
});

export const PLAY_SHAPE: Shape = [
  {
    kind: 'fill',
    points: polyline([
      [-14, -20],
      [23, 0],
      [-14, 20],
    ]),
  },
];

export const UNDO_SHAPE: Shape = [
  line([pt(-12, -6), pt(6, -6), ...arc(6, 5, 11, -90, 90), pt(-6, 16)], 5),
  line(
    polyline([
      [-6, -15],
      [-16, -6],
      [-6, 3],
    ]),
    5,
  ),
];

// the slats are cut-outs, so they take the colour of the button behind the bin
export const TRASH_SHAPE: Shape = [
  line(
    polyline([
      [-5, -13],
      [-5, -17],
      [5, -17],
      [5, -13],
    ]),
    5,
  ),
  line(
    polyline([
      [-15, -11.5],
      [15, -11.5],
    ]),
    5,
  ),
  {
    kind: 'fill',
    points: polyline([
      [-13.5, -7],
      [13.5, -7],
      [11.5, 17],
      [-11.5, 17],
    ]),
  },
  {
    ...line(
      polyline([
        [-4, 0],
        [-4, 11],
      ]),
      3,
    ),
    colour: PALETTE.danger,
  },
  {
    ...line(
      polyline([
        [4, 0],
        [4, 11],
      ]),
      3,
    ),
    colour: PALETTE.danger,
  },
];
