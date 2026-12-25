import { rotate, type Point } from '../../core';

// B4-keys: a gold ring on a shaft with two teeth, leaning up to the right, outlined in ink
export const KEY = {
  angle: -Math.PI / 7,
  ring: 7,
  bow: 4,
  shaftTo: 14,
  shaft: 4,
  tooth: { at: [4.5, 12], length: 7, width: 3 },
  rim: 2,
} as const;

export interface KeyBar {
  readonly from: Point;
  readonly to: Point;
  /** Half the width of the bar. */
  readonly radius: number;
  /** Whether the start is rounded; the shaft starts inside the bow, whose hole its round end would cover. */
  readonly roundStart: boolean;
}

export interface KeyParts {
  readonly ring: { readonly at: Point; readonly radius: number; readonly width: number };
  readonly bars: readonly KeyBar[];
}

/** The ring and the bars of a key anchored at `at`, in the anchor's frame. */
export const keyParts = ({ x, y }: Point, scale: number): KeyParts => {
  const { angle, ring, bow, shaftTo, shaft, tooth } = KEY;
  const place = (px: number, py: number): Point => {
    const r = rotate({ x: px * scale, y: py * scale }, angle);
    return { x: x + r.x, y: y + r.y };
  };
  const centre = -ring - 3;
  return {
    ring: { at: place(centre, 0), radius: ring * scale, width: bow * scale },
    bars: [
      { from: place(centre + ring, 0), to: place(shaftTo, 0), radius: (shaft / 2) * scale, roundStart: false },
      ...tooth.at.map((at) => ({
        from: place(at, 0),
        to: place(at, tooth.length),
        radius: (tooth.width / 2) * scale,
        roundStart: true,
      })),
    ],
  };
};

const ceilHalf = (value: number): number => Math.ceil(value * 2) / 2;

/** How far a key reaches from its anchor on each side, outline included, in half dp. */
export const keyExtent = (
  scale = 1,
): { readonly left: number; readonly right: number; readonly up: number; readonly down: number } => {
  const { ring, bars } = keyParts({ x: 0, y: 0 }, scale);
  const rim = KEY.rim * scale;
  const discs = [
    { at: ring.at, radius: ring.radius + ring.width / 2 + rim },
    ...bars.flatMap((bar) => [bar.from, bar.to].map((at) => ({ at, radius: bar.radius + rim }))),
  ];
  return {
    left: ceilHalf(Math.max(...discs.map(({ at, radius }) => radius - at.x))),
    right: ceilHalf(Math.max(...discs.map(({ at, radius }) => radius + at.x))),
    up: ceilHalf(Math.max(...discs.map(({ at, radius }) => radius - at.y))),
    down: ceilHalf(Math.max(...discs.map(({ at, radius }) => radius + at.y))),
  };
};
