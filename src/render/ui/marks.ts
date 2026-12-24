import { rotate, type Point } from '../../core';
import { vectors, type Gfx } from '../draw';
import { PALETTE } from '../theme';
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

export const drawBack = (gfx: Gfx, { x, y }: Point): void => {
  const { reach, lean, width } = BACK;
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
