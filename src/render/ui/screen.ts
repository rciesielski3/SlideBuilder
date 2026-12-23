import { PALETTE, TEXT_SIZE } from '../theme';
import type { HeaderLayout } from '../utils/layout';
import { buttonItem, centre, TEXT_INSET, withinCentre } from './items';
import type { MenuLayer } from './types';

const HEADER_ICON_WIDTH = 40;

// every menu screen starts with a back button, the title and a counter with a star
export const screenHeader = (layout: HeaderLayout, title: string, counter: string): MenuLayer => {
  const { total, back } = layout;
  const box = { ...total, x: total.x + HEADER_ICON_WIDTH, width: total.width - HEADER_ICON_WIDTH };
  return {
    items: [buttonItem('back', back, { type: 'back' }, [], [{ kind: 'back', at: centre(back) }])],
    texts: [
      withinCentre(title, TEXT_SIZE.body, layout.title),
      {
        text: counter,
        size: TEXT_SIZE.label,
        colour: PALETTE.ink,
        at: { x: box.x + box.width - TEXT_INSET, y: box.y + box.height / 2 },
        originX: 1,
        box,
        maxLines: 1,
      },
    ],
    icons: [{ kind: 'star', filled: true, at: { x: total.x + HEADER_ICON_WIDTH / 2, y: total.y + total.height / 2 } }],
  };
};
