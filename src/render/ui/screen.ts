import { PALETTE, TEXT_SIZE } from '../theme';
import type { HeaderLayout, Rect } from '../utils/layout';
import { afterStar, buttonItem, centre, withinCentre } from './items';
import type { MenuItem, MenuLayer } from './types';

// a pill grows with its title the way the mockups size it; the text check in e2e keeps the estimate honest
const PILL = { charWidth: 11, padding: 40 } as const;
export const HEADER_STAR = { x: 20, radius: 11 } as const;

const pill = (id: string, rect: Rect): MenuItem => ({ id, rect, look: 'pill', texts: [], icons: [] });

const totalItem = (total: Rect, counter: string, icon: 'star' | 'key'): MenuItem => {
  const middle = total.y + total.height / 2;
  return {
    ...pill('total', total),
    texts: [
      {
        text: counter,
        size: TEXT_SIZE.label,
        colour: PALETTE.ink,
        at: { x: afterStar(total.x + HEADER_STAR.x, HEADER_STAR.radius), y: middle },
        originX: 0,
        box: total,
        maxLines: 1,
      },
    ],
    icons: [
      icon === 'key'
        ? { kind: 'key', at: { x: total.x + HEADER_STAR.x, y: middle } }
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
