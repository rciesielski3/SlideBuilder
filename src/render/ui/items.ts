import type { Point } from '../../core';
import { keyExtent } from './keyShape';
import { PALETTE, UI } from '../theme';
import { starPoints } from '../utils/iconShapes';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import type { IconSpec, MenuItem, TextSpec } from './types';

/** How far a pressed item sinks; a row with a switch stays put, only its knob moves. */
export const pressShift = ({ id, event, icons }: MenuItem, pressedId: string | undefined): number =>
  id === pressedId && event !== undefined && !icons.some(({ kind }) => kind === 'switch') ? UI.press.shift : 0;

const TEXT_INSET = 12;
const TEXT_SLACK = 5;
export const LINE_HEIGHT = 1.35;
// the mitred outline of a star's side tip reaches about 3 dp past its radius
const STAR_TIP = 3;
export const STAR_TEXT_GAP = 6;
/** The gap between an icon and the text beside it in a dialog row and in the key counter. */
export const ICON_GAP = 8;
/** How far the drawn key reaches around its anchor, outline included. */
export const KEY_REACH = keyExtent();
/** How far the star of a dialog row reaches to the right of its centre, outline tips included. */
export const starReach = (radius: number): number => radius + STAR_TIP;

/** How far a mark on a card keeps from the inner edge of the card's frame. */
export const MARK_GAP = 8;
/** The frames of the cards that carry marks; their strokes are centred on the card's edge. */
export const FRAME = { flat: { line: 3 }, worn: { radius: 13, line: 4 } } as const;
export const WORN_BADGE = { radius: 10, line: 2.5 } as const;
export const STAR_ART = { line: 2, drop: 2, lineShare: 0.09, small: { under: 6, line: 1.2 } } as const;
export const GIFT_ART = {
  line: 1.6,
  lid: 0.3,
  lidOver: 0.08,
  ribbon: 0.22,
  bow: 0.16,
  bodyHeight: 0.7,
  lidShade: 0.3,
} as const;

/** How far the padlock reaches around its anchor at scale 1, stroke included. */
export const LOCK_REACH = {
  side: UI.lock.width / 2,
  above: UI.lock.height / 2 + UI.lock.shackle + UI.lock.stroke / 2,
  below: UI.lock.height - UI.lock.corner,
} as const;

// at the usual width the ink of a very small star covers its gold
export const starLine = (radius: number): number =>
  radius < STAR_ART.small.under ? STAR_ART.small.line : Math.max(STAR_ART.line, radius * STAR_ART.lineShare);

/** How far a filled star reaches around its centre, outline and drop included. */
export const starExtent = (
  radius: number,
): { readonly side: number; readonly above: number; readonly below: number; readonly tipRise: number } => {
  const [tip = { x: 0, y: 0 }, notch = tip] = starPoints(1);
  const halfTip = Math.abs(notch.x - tip.x) / Math.hypot(notch.x - tip.x, notch.y - tip.y);
  // the outline's joins are mitred, so a tip reaches much further than half the line
  const reach = radius + starLine(radius) / 2 / halfTip;
  return {
    side: reach * Math.cos(Math.PI / 10),
    above: reach,
    below: reach * Math.cos(Math.PI / 5) + STAR_ART.drop,
    tipRise: reach * Math.sin(Math.PI / 10),
  };
};

/** How far the gift reaches around its centre; `lidAbove` is where its square top corners are. */
export const giftExtent = (
  size: number,
): { readonly side: number; readonly above: number; readonly lidAbove: number } => {
  const { line, lidOver, bow, bodyHeight } = GIFT_ART;
  const lidAbove = size * (bodyHeight - 0.5) + line / 2;
  // the bow stands 1.6 of its loop's radius above the lid
  return { side: size * (0.5 + lidOver) + line / 2, above: lidAbove + size * bow * 1.6, lidAbove };
};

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
