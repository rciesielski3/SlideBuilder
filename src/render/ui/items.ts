import type { Point } from '../../core';
import { PALETTE } from '../theme';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import type { IconSpec, MenuItem, TextSpec } from './types';

const TEXT_INSET = 12;
const TEXT_SLACK = 5;
const LINE_HEIGHT = 1.35;
// the mitred outline of a star's side tip reaches about 3 dp past its radius
const STAR_TIP = 3;
export const STAR_TEXT_GAP = 6;
/** The gap between an icon and the text beside it in a dialog row and in the key counter. */
export const ICON_GAP = 8;
// how far the drawn key reaches to the left and to the right of its anchor, outline included; keep in step with `drawKey`
export const KEY_REACH = { left: 19.5, right: 17 } as const;
/** How far the star of a dialog row reaches to the right of its centre, outline tips included. */
export const starReach = (radius: number): number => radius + STAR_TIP;

/** Where a counter starts so it keeps `STAR_TEXT_GAP` clear of the star before it. */
export const afterStar = (x: number, radius: number): number => x + radius + STAR_TIP + STAR_TEXT_GAP;

export const centre = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });

/** A box tall enough for `lines` of text centred at `y`, with the slack the e2e text check asks for. */
export const rowBox = (x: number, width: number, y: number, size: number, lines = 1): Rect => {
  const half = (lines * size * LINE_HEIGHT) / 2 + TEXT_SLACK;
  return { x, y: y - half, width, height: 2 * half };
};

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

export const alignedLeft = (spec: TextSpec): TextSpec => ({ ...spec, align: 'left' });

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
