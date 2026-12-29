import { describe, expect, it } from 'vitest';
import { PACK_KEYS } from '../../core';
import { UI } from '../theme';
import { keyPillWidth } from '../ui/screen';
import { MENU_GAP, MIN_TARGET, PAGER, type Rect } from './layout';
import { LOOK_CARDS, LOOK_TABS, lookLayout, type LookLayout, type LookTab } from './lookLayout';
import { pageCount } from './mapPages';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const notch = { top: 24, right: 0, bottom: 16, left: 48 };
const SCREENS = [
  { name: '568x320', size: { width: 568, height: 320 }, safe: none },
  {
    name: '568x320 with cut-outs',
    size: { width: 568, height: 320 },
    safe: { top: 0, right: 59, bottom: 21, left: 59 },
  },
  { name: '640x360', size: { width: 640, height: 360 }, safe: none },
  { name: '640x360 with cut-outs', size: { width: 640, height: 360 }, safe: notch },
  { name: '844x390', size: { width: 844, height: 390 }, safe: none },
  { name: '844x390 with cut-outs', size: { width: 844, height: 390 }, safe: notch },
] as const;
const ITEMS = [5, 6, 7, 8, 12, 13] as const;
const MOST_KEYS = Object.values(PACK_KEYS).reduce((sum, keys) => sum + keys, 0);

const inside = (a: Rect, b: Rect): boolean =>
  a.x >= b.x - 0.001 &&
  a.y >= b.y - 0.001 &&
  a.x + a.width <= b.x + b.width + 0.001 &&
  a.y + a.height <= b.y + b.height + 0.001;
const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.width <= b.x + 0.001 ||
  b.x + b.width <= a.x + 0.001 ||
  a.y + a.height <= b.y + 0.001 ||
  b.y + b.height <= a.y + 0.001;
const face = (r: Rect): Rect => ({ ...r, height: r.height + UI.lip });

const layoutOf = (
  { size, safe }: (typeof SCREENS)[number],
  tab: LookTab,
  items: number,
  tabs: number = LOOK_TABS.length,
): LookLayout => lookLayout(size, safe, { tab, colours: 4, tabs, pages: pageCount(items, LOOK_CARDS[tab]) });

describe.each(SCREENS)('look layout on $name', (screen) => {
  const { size, safe } = screen;
  const counterAt = (layout: LookLayout): number => {
    const { total } = layout.header;
    return total.x + total.width - keyPillWidth(String(MOST_KEYS));
  };

  describe.each(LOOK_TABS)('the %s tab', (tab) => {
    it.each(ITEMS)(
      'turns %i things into pages of the cards a page holds, and shows a pager only when there are several',
      (items) => {
        const layout = layoutOf(screen, tab, items);
        const pages = pageCount(items, LOOK_CARDS[tab]);
        expect(layout.cards.length).toBe(LOOK_CARDS[tab]);
        expect(layout.pager?.dots.length).toBe(pages > 1 ? pages : undefined);
      },
    );

    it.each(ITEMS)('keeps the cards as high with the pager as without it (%i things)', (items) => {
      const alone = layoutOf(screen, tab, 1);
      const paged = layoutOf(screen, tab, items);
      expect(paged.cards.map((c) => c.rect)).toEqual(alone.cards.map((c) => c.rect));
      expect(paged.panel).toEqual(alone.panel);
      expect(paged.preview).toEqual(alone.preview);
    });

    it('holds its cards, with their lips, in the area that turns the page, inside the panel and off the tabs', () => {
      const layout = layoutOf(screen, tab, 13);
      for (const { rect } of layout.cards) expect(inside(face(rect), layout.area)).toBe(true);
      expect(inside(layout.area, layout.panel)).toBe(true);
      for (const t of layout.tabs) expect(apart(layout.area, t)).toBe(true);
      for (const s of layout.swatches)
        expect(layout.colourCard !== undefined || apart(layout.area, s.touch)).toBe(true);
    });
  });

  describe('the pager', () => {
    const pagers = [2, 3, 5, 6, 9].map((pages) => ({
      pages,
      layout: lookLayout(size, safe, { tab: 'head', colours: 4, pages }),
    }));

    it.each(pagers)('stands in the top bar, in two arrows a touch wide ($pages pages)', ({ layout }) => {
      const { pager, header } = layout;
      if (!pager) throw new Error('no pager');
      for (const arrow of [pager.prev, pager.next]) {
        expect(arrow.width).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(arrow.height).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(arrow.y).toBe(header.back.y);
      }
    });

    it.each(pagers)(
      'keeps 8 dp from the title and from the key counter, however many keys ($pages pages)',
      ({ layout }) => {
        const { pager, header } = layout;
        if (!pager) throw new Error('no pager');
        expect(pager.prev.x - MENU_GAP).toBeGreaterThanOrEqual(header.title.x + header.title.width - 0.001);
        expect(pager.next.x + pager.next.width + MENU_GAP).toBeLessThanOrEqual(counterAt(layout) + 0.001);
        expect(header.title.width).toBeGreaterThan(0);
      },
    );

    it.each(pagers)(
      'is centred over the panel or, where the counter is in the way, as far left as it needs ($pages pages)',
      ({ layout }) => {
        const { pager, panel } = layout;
        if (!pager) throw new Error('no pager');
        const middle = (pager.prev.x + pager.next.x + pager.next.width) / 2;
        const centred = Math.abs(middle - (panel.x + panel.width / 2)) < 0.001;
        const flush = Math.abs(pager.next.x + pager.next.width + MENU_GAP - counterAt(layout)) < 0.001;
        expect(centred || flush).toBe(true);
      },
    );

    it('does not move its arrows with the number of pages', () => {
      const [first, ...rest] = pagers;
      for (const { layout } of rest) {
        expect(layout.pager?.prev).toEqual(first?.layout.pager?.prev);
        expect(layout.pager?.next).toEqual(first?.layout.pager?.next);
        expect(layout.header.title).toEqual(first?.layout.header.title);
      }
    });

    it('keeps the dots between the arrows, at their pitch up to five and closer beyond', () => {
      for (const { pages, layout } of pagers) {
        const dots = layout.pager?.dots ?? [];
        const [a, b] = dots;
        if (!a || !b || !layout.pager) throw new Error('no dots');
        const { dot, pitch } = PAGER;
        expect(Math.abs(b.x - a.x)).toBeCloseTo(pages <= 5 ? pitch : Math.abs(b.x - a.x), 5);
        if (pages > 5) expect(Math.abs(b.x - a.x)).toBeLessThan(pitch);
        const first = dots[0]?.x ?? 0;
        const last = dots[dots.length - 1]?.x ?? 0;
        expect(first - dot.current).toBeGreaterThanOrEqual(layout.pager.prev.x + layout.pager.prev.width);
        expect(last + dot.current).toBeLessThanOrEqual(layout.pager.next.x);
      }
    });

    it('is left out with one page, and the title then has the room it had before', () => {
      const one = lookLayout(size, safe, { tab: 'head', colours: 4, pages: 1 });
      expect(one.pager).toBeUndefined();
      expect(one.header.title.width).toBeGreaterThanOrEqual((pagers[0]?.layout.header.title.width ?? 0) - 0.001);
    });
  });

  describe('the tabs', () => {
    it.each([3, 4])('fit %i of them side by side, each a touch wide and tall, inside the panel', (count) => {
      const layout = layoutOf(screen, 'head', 6, count);
      expect(layout.tabs.length).toBe(count);
      layout.tabs.forEach((tab, i) => {
        expect(tab.width).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(tab.height).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(inside(tab, layout.panel)).toBe(true);
        const next = layout.tabs[i + 1];
        if (next) expect(apart(tab, next)).toBe(true);
      });
    });
  });

  describe('the colours on the hair tab', () => {
    const layout = layoutOf(screen, 'hair', 13);

    it('keep touch areas a touch wide, apart from each other and from every card, inside the panel', () => {
      expect(layout.swatches.length).toBe(4);
      layout.swatches.forEach(({ touch }, i) => {
        expect(touch.width).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(touch.height).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(inside(touch, layout.panel)).toBe(true);
        for (const other of layout.swatches.slice(i + 1)) expect(apart(touch, other.touch)).toBe(true);
        for (const { rect } of layout.cards) expect(apart(touch, rect)).toBe(true);
        for (const t of layout.tabs) expect(apart(touch, t)).toBe(true);
      });
    });

    it('stand centred in the colour card where there is one, each in its own quarter', () => {
      const card = layout.colourCard;
      if (!card) {
        expect(size.width).toBeGreaterThanOrEqual(700);
        return;
      }
      const middle = {
        x: layout.swatches.reduce((sum, s) => sum + s.at.x, 0) / 4,
        y: layout.swatches.reduce((sum, s) => sum + s.at.y, 0) / 4,
      };
      expect(middle.x).toBeCloseTo(card.x + card.width / 2, 5);
      expect(middle.y).toBeCloseTo(card.y + card.height / 2, 5);
      for (const { at } of layout.swatches) {
        expect(at.x - layout.swatchRing).toBeGreaterThanOrEqual(card.x);
        expect(at.x + layout.swatchRing).toBeLessThanOrEqual(card.x + card.width);
        expect(at.y - layout.swatchRing).toBeGreaterThanOrEqual(card.y);
        expect(at.y + layout.swatchRing).toBeLessThanOrEqual(card.y + card.height);
      }
    });

    it('have five hairstyles beside them on a narrow screen and under five on a wide one', () => {
      expect(layout.cards.length).toBe(5);
      expect(layout.colourCard === undefined).toBe(size.width >= 700);
    });
  });
});
