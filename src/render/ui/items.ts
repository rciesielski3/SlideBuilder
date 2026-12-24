import type { Point } from '../../core';
import { PALETTE } from '../theme';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import type { IconSpec, MenuItem, TextSpec } from './types';

const TEXT_INSET = 12;
// the mitred outline of a star's side tip reaches about 3 dp past its radius
const STAR_TIP = 3;
export const STAR_TEXT_GAP = 6;

/** Where a counter starts so it keeps `STAR_TEXT_GAP` clear of the star before it. */
export const afterStar = (x: number, radius: number): number => x + radius + STAR_TIP + STAR_TEXT_GAP;

export const centre = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });

export const centred = (
  text: string,
  size: number,
  box: Rect,
  at: Point,
  colour: number = PALETTE.ink,
  maxLines = 1,
): TextSpec => ({
  text,
  size,
  colour,
  at,
  originX: 0.5,
  box,
  maxLines,
  wrapWidth: box.width - 2 * TEXT_INSET,
});

export const withinCentre = (text: string, size: number, box: Rect, colour?: number): TextSpec =>
  centred(text, size, box, centre(box), colour);

export const leftAligned = (text: string, size: number, box: Rect, inset: number, colour?: number): TextSpec => ({
  ...centred(text, size, box, { x: box.x + inset, y: box.y + box.height / 2 }, colour),
  originX: 0,
  wrapWidth: box.width - 2 * inset,
});

export const buttonItem = (
  id: string,
  rect: Rect,
  event: MenuEvent,
  texts: TextSpec[],
  icons: IconSpec[] = [],
): MenuItem => ({
  id,
  rect,
  look: 'button',
  event,
  texts,
  icons,
});
