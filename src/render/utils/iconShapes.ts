import type { Goal, Point } from '../../core';

// a part without a colour takes the colour the icon is drawn in; a cut-out takes the colour of the face behind it
export type ShapePart = (
  | { readonly kind: 'line'; readonly points: readonly Point[]; readonly width: number; readonly closed?: boolean }
  | { readonly kind: 'fill'; readonly points: readonly Point[] }
  | { readonly kind: 'dot'; readonly at: Point; readonly radius: number }
) & { readonly colour?: number; readonly cutout?: true };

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

const quadratic = (from: Point, control: Point, to: Point): Point[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    const u = 1 - t;
    return pt(
      u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      u * u * from.y + 2 * u * t * control.y + t * t * to.y,
    );
  });

const STAR_INNER = 0.48;

export const starPoints = (radius: number): Point[] =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? radius : radius * STAR_INNER;
    return pt(Math.cos(angle) * r, Math.sin(angle) * r);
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

export const GRID_SHAPE: Shape = [-11, 3].flatMap((dx) =>
  [-11, 3].map((dy): ShapePart => ({
    kind: 'fill',
    points: polyline([
      [dx, dy],
      [dx + 9, dy],
      [dx + 9, dy + 9],
      [dx, dy + 9],
    ]),
  })),
);

const turned = (coords: readonly [number, number][], degrees: number): Point[] => {
  const angle = degrees * DEGREES;
  return coords.map(([x, y]) =>
    pt(x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)),
  );
};

// B4-result: a pencil leaning right
export const EDIT_SHAPE: Shape = [
  line(
    turned(
      [
        [-5, -14],
        [5, -14],
        [5, 8],
        [0, 15],
        [-5, 8],
      ],
      45,
    ),
    3.5,
    true,
  ),
  line(
    turned(
      [
        [-5, -8],
        [5, -8],
      ],
      45,
    ),
    3.5,
  ),
];

export const CHECK_SHAPE: Shape = [
  line(
    polyline([
      [-10, 0],
      [-3, 8],
      [10, -8],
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
    cutout: true,
  },
  {
    ...line(
      polyline([
        [4, 0],
        [4, 11],
      ]),
      3,
    ),
    cutout: true,
  },
];

const flag: Shape = [
  line(
    polyline([
      [-7, 10],
      [-7, -10],
    ]),
    3,
  ),
  {
    kind: 'fill',
    points: polyline([
      [-7, -10],
      [8, -10],
      [4, -5],
      [8, 0],
      [-7, 0],
    ]),
  },
  line(
    polyline([
      [-7, -10],
      [8, -10],
      [4, -5],
      [8, 0],
      [-7, 0],
    ]),
    3,
    true,
  ),
];

const hops: Shape = [
  line(
    [
      ...quadratic(pt(-12.6, 9), pt(-7.8, -10.4), pt(-2.2, 9)),
      ...quadratic(pt(-2.2, 9), pt(1.8, -4), pt(5.8, 2.4)).slice(1),
    ],
    4,
  ),
  { kind: 'dot', at: pt(8.2, -5), radius: 4.4 },
];

const speed: Shape = [
  line(arc(0, 4.9, 13.5, 157.8, 382.2), 4),
  line(
    polyline([
      [0, 5],
      [7, -3],
    ]),
    4,
  ),
  { kind: 'dot', at: pt(0, 5), radius: 2.4 },
];

const time: Shape = [
  line(arc(0, 2, 10.5, 0, 360, 24), 4, true),
  line(
    polyline([
      [0, -3],
      [0, 2],
      [4, 4.5],
    ]),
    3.2,
  ),
  line(
    polyline([
      [0, -11],
      [0, -13],
    ]),
    3.6,
  ),
  line(
    polyline([
      [-4.5, -14],
      [4.5, -14],
    ]),
    3.6,
  ),
];

const feet: Shape = [
  { kind: 'dot', at: pt(0, -8), radius: 4 },
  {
    kind: 'fill',
    points: polyline([
      [-2, -3],
      [2, -3],
      [2, 3],
      [7, 10],
      [3, 10],
      [0, 5],
      [-3, 10],
      [-7, 10],
      [-2, 3],
    ]),
  },
  {
    kind: 'fill',
    points: polyline([
      [-9, 10],
      [9, 10],
      [9, 12.5],
      [-9, 12.5],
    ]),
  },
];

const score: Shape = [line(starPoints(12), 3, true)];

// the 30 dp art sits in a 40 dp pill and a result row, so it is drawn smaller
export const GOAL_ICON_SCALE = 0.75;

export const GOAL_SHAPES: Readonly<Record<Goal['type'], Shape>> = {
  finish: flag,
  minHops: hops,
  minTopSpeed: speed,
  landOnFeet: feet,
  maxTime: time,
  minScore: score,
};
