import type { Point } from '../../core';
import { PALETTE } from '../theme';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import type { IconSpec, MenuItem, TextSpec } from './types';

export const TEXT_INSET = 12;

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
