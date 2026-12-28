import { rotate, type Point } from '../../core';
import { vectors, type Gfx } from '../draw';
import { PALETTE } from '../theme';
import { mix } from '../utils/colour';
import { keyParts, KEY } from './keyShape';
import { starPoints } from '../utils/iconShapes';
import type { Rect } from '../utils/layout';

const STAR = { line: 2, drop: 2, lineShare: 0.09 } as const;
const BACK = { reach: 9, lean: 4.5, width: 5 } as const;
// B4-home: eight teeth around a thick ring
const GEAR = { teeth: 8, tooth: { half: 3.5, from: 8, to: 17 }, ring: 9, line: 6.5 } as const;
const BAR_LINE = 2;
const PILL_LINE = 2;

// a gold star stands on a darker copy of itself; an empty one is white with a grey-blue line
export const drawStar = (gfx: Gfx, { x, y }: Point, filled: boolean, radius: number): void => {
  const line = Math.max(STAR.line, radius * STAR.lineShare);
  const at = (dy: number): ReturnType<typeof vectors> =>
    vectors(starPoints(radius).map((p) => ({ x: x + p.x, y: y + dy + p.y })));
  if (filled) {
    gfx.fillStyle(PALETTE.starShade, 1).fillPoints(at(STAR.drop), true);
    gfx.lineStyle(line, PALETTE.ink, 1).strokePoints(at(STAR.drop), true);
  }
  gfx.fillStyle(filled ? PALETTE.star : PALETTE.surface, 1).fillPoints(at(0), true);
  gfx.lineStyle(line, filled ? PALETTE.ink : PALETTE.lockedLine, 1).strokePoints(at(0), true);
};

export const drawBack = (gfx: Gfx, { x, y }: Point, direction: 1 | -1 = 1): void => {
  const { reach, width } = BACK;
  const lean = direction * BACK.lean;
  gfx.lineStyle(width, PALETTE.ink, 1);
  gfx.lineBetween(x + lean, y - reach, x - lean, y).lineBetween(x - lean, y, x + lean, y + reach);
  gfx.fillStyle(PALETTE.ink, 1);
  for (const p of [
    { x: x + lean, y: y - reach },
    { x: x - lean, y },
    { x: x + lean, y: y + reach },
  ])
    gfx.fillCircle(p.x, p.y, width / 2);
};

export const drawGear = (gfx: Gfx, { x, y }: Point): void => {
  const { teeth, tooth, ring, line } = GEAR;
  const corners = [
    { x: -tooth.half, y: -tooth.to },
    { x: tooth.half, y: -tooth.to },
    { x: tooth.half, y: -tooth.from },
    { x: -tooth.half, y: -tooth.from },
  ];
  gfx.fillStyle(PALETTE.ink, 1);
  for (let i = 0; i < teeth; i++) {
    const at = corners.map((corner) => rotate(corner, (i * 2 * Math.PI) / teeth));
    gfx.fillPoints(vectors(at.map((p) => ({ x: x + p.x, y: y + p.y }))), true);
  }
  gfx.lineStyle(line, PALETTE.ink, 1).strokeCircle(x, y, ring);
};

export const drawPill = (gfx: Gfx, { x, y, width, height }: Rect, fill: number = PALETTE.surface): void => {
  gfx.fillStyle(fill, 1).fillRoundedRect(x, y, width, height, height / 2);
  gfx.lineStyle(PILL_LINE, PALETTE.ink, 1).strokeRoundedRect(x, y, width, height, height / 2);
};

export const drawBar = (gfx: Gfx, rect: Rect, fraction: number, fill: number, line: number): void => {
  const radius = rect.height / 2;
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, radius);
  if (fraction > 0) {
    gfx
      .fillStyle(fill, 1)
      .fillRoundedRect(rect.x, rect.y, Math.max(rect.height, rect.width * fraction), rect.height, radius);
  }
  gfx.lineStyle(BAR_LINE, line, 1).strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, radius);
};

// B4-home: a T-shirt, the Look button
const SHIRT = { line: 2.5, curve: 6 } as const;
const SHIRT_OUTLINE: readonly Point[] = [
  { x: 7, y: -13 },
  { x: 18, y: -6 },
  { x: 13, y: 4 },
  { x: 9, y: 2 },
  { x: 9, y: 14 },
  { x: -9, y: 14 },
  { x: -9, y: 2 },
  { x: -13, y: 4 },
  { x: -18, y: -6 },
  { x: -7, y: -13 },
];

export const drawShirt = (gfx: Gfx, { x, y }: Point): void => {
  // the neckline dips from one shoulder to the other along a quadratic curve
  const neck = Array.from({ length: SHIRT.curve - 1 }, (_, i) => {
    const t = (i + 1) / SHIRT.curve;
    return { x: -7 + 14 * t, y: (1 - t) ** 2 * -13 + 2 * t * (1 - t) * -6 + t ** 2 * -13 };
  });
  const points = vectors([...SHIRT_OUTLINE, ...neck].map((p) => ({ x: x + p.x, y: y + p.y })));
  gfx.fillStyle(PALETTE.ink, 1).fillPoints(points, true);
  gfx.lineStyle(SHIRT.line, PALETTE.ink, 1).strokePoints(points, true);
};

const SWATCH_LINE = 3;
const RING_LINE = 4;
const FADED = 0.35;

export const drawSwatch = (
  gfx: Gfx,
  { x, y }: Point,
  colour: number,
  {
    radius,
    ring,
    chosen,
    faded,
  }: { readonly radius: number; readonly ring: number; readonly chosen: boolean; readonly faded: boolean },
): void => {
  const alpha = faded ? FADED : 1;
  if (chosen) {
    gfx.fillStyle(PALETTE.goalEarned, 1).fillCircle(x, y, ring);
    gfx.lineStyle(RING_LINE, PALETTE.ink, 1).strokeCircle(x, y, ring);
  }
  gfx.fillStyle(colour, alpha).fillCircle(x, y, radius);
  gfx.lineStyle(SWATCH_LINE, PALETTE.ink, alpha).strokeCircle(x, y, radius);
};

const WORN = { radius: 11, line: 2.5, check: 3 } as const;

/** The green badge on the thing the rider wears. */
export const drawWornBadge = (gfx: Gfx, { x, y }: Point): void => {
  gfx.fillStyle(PALETTE.go, 1).fillCircle(x, y, WORN.radius);
  gfx.lineStyle(WORN.line, PALETTE.ink, 1).strokeCircle(x, y, WORN.radius);
  gfx.lineStyle(WORN.check, PALETTE.ink, 1);
  gfx.lineBetween(x - 5, y, x - 1, y + 4).lineBetween(x - 1, y + 4, x + 6, y - 4);
};

const GIFT = { line: 1.6, lid: 0.3, lidOver: 0.08, ribbon: 0.22, bow: 0.16, bodyHeight: 0.7, lidShade: 0.3 } as const;

// full colour on every card, even a greyed one: it is the one thing on a locked card that says what waits there
export const drawGift = (gfx: Gfx, { x, y }: Point, size: number): void => {
  const { line, lid, lidOver, ribbon, bow } = GIFT;
  const left = x - size / 2;
  const top = y - size / 2;
  const lidHeight = size * lid;
  const bodyTop = top + size - size * GIFT.bodyHeight;
  const over = size * lidOver;
  const bodyColour = PALETTE.tower;
  const ribbonWidth = size * ribbon;
  gfx.fillStyle(bodyColour, 1).fillRect(left, bodyTop + lidHeight / 2, size, size * GIFT.bodyHeight - lidHeight / 2);
  gfx
    .lineStyle(line, PALETTE.ink, 1)
    .strokeRect(left, bodyTop + lidHeight / 2, size, size * GIFT.bodyHeight - lidHeight / 2);
  gfx
    .fillStyle(mix(bodyColour, PALETTE.surface, GIFT.lidShade), 1)
    .fillRect(left - over, bodyTop, size + 2 * over, lidHeight);
  gfx.lineStyle(line, PALETTE.ink, 1).strokeRect(left - over, bodyTop, size + 2 * over, lidHeight);
  gfx.fillStyle(PALETTE.star, 1).fillRect(x - ribbonWidth / 2, bodyTop, ribbonWidth, size * GIFT.bodyHeight);
  gfx.lineStyle(line, PALETTE.ink, 1).strokeRect(x - ribbonWidth / 2, bodyTop, ribbonWidth, size * GIFT.bodyHeight);
  const loop = size * bow;
  for (const side of [-1, 1]) {
    gfx.fillStyle(PALETTE.star, 1).fillCircle(x + side * loop, bodyTop - loop * 0.6, loop);
    gfx.lineStyle(line, PALETTE.ink, 1).strokeCircle(x + side * loop, bodyTop - loop * 0.6, loop);
  }
};

// every part is inked `rim` wider and then filled in gold on top, so the outline is one even line around the whole key
export const drawKey = (gfx: Gfx, at: Point, scale = 1): void => {
  const { ring, bars } = keyParts(at, scale);
  const paint = (colour: number, grow: number): void => {
    gfx.lineStyle(ring.width + 2 * grow, colour, 1).strokeCircle(ring.at.x, ring.at.y, ring.radius);
    gfx.fillStyle(colour, 1);
    for (const { from, to, radius, roundStart } of bars) {
      const r = radius + grow;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const [nx, ny] = [(-(to.y - from.y) / length) * r, ((to.x - from.x) / length) * r];
      gfx.fillPoints(
        vectors([
          { x: from.x + nx, y: from.y + ny },
          { x: to.x + nx, y: to.y + ny },
          { x: to.x - nx, y: to.y - ny },
          { x: from.x - nx, y: from.y - ny },
        ]),
        true,
      );
      gfx.fillCircle(to.x, to.y, r);
      if (roundStart) gfx.fillCircle(from.x, from.y, r);
    }
  };
  paint(PALETTE.ink, KEY.rim * scale);
  paint(PALETTE.star, 0);
};
