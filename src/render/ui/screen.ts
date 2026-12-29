import { PALETTE, TEXT_SIZE } from '../theme';
import type { HeaderLayout, PagerLayout, Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import { afterStar, buttonItem, centre, ICON_GAP, KEY_REACH, withinCentre } from './items';
import type { MenuItem, MenuLayer } from './types';

// a pill grows with its title the way the mockups size it; the text check in e2e keeps the estimate honest
const PILL = { charWidth: 11, padding: 40 } as const;
// the key counter hugs its content: this much between the outline and the key, and between the number and the outline
export const KEY_PILL = { margin: 10, digitWidth: 11 } as const;
export const HEADER_STAR = { x: 20, radius: 11 } as const;

const pill = (id: string, rect: Rect): MenuItem => ({ id, rect, look: 'pill', texts: [], icons: [] });

/** How wide the key counter is with `counter` in it. */
export const keyPillWidth = (counter: string): number =>
  2 * KEY_PILL.margin + KEY_REACH.left + KEY_REACH.right + ICON_GAP + counter.length * KEY_PILL.digitWidth;

// the key counter shrinks to its content and keeps the right edge of the room it was given
const keyPill = (room: Rect, counter: string): Rect => {
  const width = keyPillWidth(counter);
  return { ...room, x: room.x + room.width - width, width };
};

const totalItem = (room: Rect, counter: string, icon: 'star' | 'key'): MenuItem => {
  const total = icon === 'key' ? keyPill(room, counter) : room;
  const middle = total.y + total.height / 2;
  const keyX = total.x + KEY_PILL.margin + KEY_REACH.left;
  return {
    ...pill('total', total),
    texts: [
      {
        text: counter,
        size: TEXT_SIZE.label,
        colour: PALETTE.ink,
        at: {
          x:
            icon === 'key' ? keyX + KEY_REACH.right + ICON_GAP : afterStar(total.x + HEADER_STAR.x, HEADER_STAR.radius),
          y: middle,
        },
        originX: 0,
        box: total,
        maxLines: 1,
      },
    ],
    icons: [
      icon === 'key'
        ? { kind: 'key', at: { x: keyX, y: middle } }
        : { kind: 'star', filled: true, radius: HEADER_STAR.radius, at: { x: total.x + HEADER_STAR.x, y: middle } },
    ],
  };
};

// every menu screen starts with a back button, the title and an optional counter with a star or a key
export const screenHeader = (
  layout: HeaderLayout,
  title: string,
  counter?: string,
  icon: 'star' | 'key' = 'star',
): MenuLayer => {
  const { total, back } = layout;
  const titleRect = {
    ...layout.title,
    width: Math.min(layout.title.width, title.length * PILL.charWidth + PILL.padding),
  };
  return {
    items: [
      buttonItem('back', back, { type: 'back' }, [], [{ kind: 'back', at: centre(back) }]),
      { ...pill('title', titleRect), texts: [withinCentre(title, TEXT_SIZE.label, titleRect)] },
      ...(counter === undefined ? [] : [totalItem(total, counter, icon)]),
    ],
    texts: [],
    icons: [],
  };
};

/** The arrows and the dots of a pager, the same on every screen that pages; an arrow is left out where no page follows. */
export const pagerLayer = (
  pager: PagerLayout,
  page: number,
  turn: (page: number) => MenuEvent,
): Pick<MenuLayer, 'items' | 'icons'> => {
  const arrow = (id: string, rect: Rect, to: number, kind: 'back' | 'forward'): MenuItem => ({
    ...buttonItem(id, rect, turn(to), [], [{ kind, at: centre(rect) }]),
    look: 'round',
  });
  return {
    items: [
      ...(page > 0 ? [arrow('page:prev', pager.prev, page - 1, 'back')] : []),
      ...(page < pager.dots.length - 1 ? [arrow('page:next', pager.next, page + 1, 'forward')] : []),
    ],
    icons: pager.dots.map((at, i) => ({ kind: 'pageDot', at, current: i === page })),
  };
};
