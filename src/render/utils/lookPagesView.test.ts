import { afterEach, describe, expect, it } from 'vitest';
import { ALL_KEYS_PACK, freshProgress, type Progress } from '../../core';
import { setLocale, type Locale } from '../locale';
import { syntheticCatalogue, TEST_WORLD } from '../testFixtures';
import { centre } from '../ui/items';
import { t } from '../uiStrings';
import type { IconSpec, MenuItem, MenuLayer } from '../ui/types';
import { MENU_GAP, MIN_TARGET, type Rect } from './layout';
import { LOOK_CARDS, LOOK_TABS, lookLayout, type LookTab } from './lookLayout';
import { lookView } from './lookView';
import { menuView, tapEvent } from './menuView';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  { name: '568x320', size: { width: 568, height: 320 }, safe: none },
  {
    name: '568x320 with cut-outs',
    size: { width: 568, height: 320 },
    safe: { top: 0, right: 59, bottom: 21, left: 59 },
  },
  { name: '640x360', size: { width: 640, height: 360 }, safe: none },
  {
    name: '640x360 with cut-outs',
    size: { width: 640, height: 360 },
    safe: { top: 24, right: 0, bottom: 16, left: 48 },
  },
  { name: '844x390', size: { width: 844, height: 390 }, safe: none },
  {
    name: '844x390 with cut-outs',
    size: { width: 844, height: 390 },
    safe: { top: 24, right: 0, bottom: 16, left: 48 },
  },
] as const;
const COUNTS = [5, 6, 7, 8, 12, 13] as const;
const LOCALES: readonly Locale[] = ['pl', 'en'];
const worlds = [TEST_WORLD];
const withKeys: Progress = { ...freshProgress(), packs: ['keys_3'] };
const bought = (progress: Progress, bonus: boolean): Progress => (bonus ? progress : { ...progress, packs: [] });

const pagesOf = (count: number, tab: LookTab): number => Math.max(1, Math.ceil(count / LOOK_CARDS[tab]));

afterEach(() => {
  setLocale('pl');
});

const idsOf = (layer: MenuLayer, prefix: string): string[] =>
  layer.items.filter((i) => i.id.startsWith(prefix)).map((i) => i.id);
const itemOf = (layer: MenuLayer, id: string): MenuItem | undefined => layer.items.find((i) => i.id === id);
const dots = (layer: MenuLayer): IconSpec[] => layer.icons.filter((i) => i.kind === 'pageDot');
const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.width <= b.x + 0.001 ||
  b.x + b.width <= a.x + 0.001 ||
  a.y + a.height <= b.y + 0.001 ||
  b.y + b.height <= a.y + 0.001;

describe.each(LOCALES)('the look screen in %s with a catalogue of any size', (locale) => {
  describe.each(SCREENS)('on $name', ({ size, safe }) => {
    describe.each(LOOK_TABS)('the %s tab', (tab) => {
      it.each(COUNTS)('pages %i things, every page full but the last, in order', (count) => {
        setLocale(locale);
        const catalogue = syntheticCatalogue({ [tab]: count });
        const pages = pagesOf(count, tab);
        const perPage = LOOK_CARDS[tab];
        const seen: string[] = [];
        for (let page = 0; page < pages; page += 1) {
          const layer = lookView(tab, page, size, safe, freshProgress(), worlds, catalogue);
          const ids = idsOf(layer, 'skin:');
          expect(ids.length).toBe(Math.min(perPage, count - page * perPage));
          seen.push(...ids);
        }
        expect(seen).toEqual(Array.from({ length: count }, (_, i) => `skin:${tab}-${String(i + 1)}`));
      });

      it.each(COUNTS)(
        'shows arrows and dots only with several pages, the edge ones without the arrow that has nowhere to go (%i things)',
        (count) => {
          setLocale(locale);
          const catalogue = syntheticCatalogue({ [tab]: count });
          const pages = pagesOf(count, tab);
          for (let page = 0; page < pages; page += 1) {
            const layer = lookView(tab, page, size, safe, freshProgress(), worlds, catalogue);
            expect(idsOf(layer, 'page:')).toEqual(
              pages === 1 ? [] : [...(page > 0 ? ['page:prev'] : []), ...(page < pages - 1 ? ['page:next'] : [])],
            );
            expect(dots(layer).length).toBe(pages === 1 ? 0 : pages);
            if (pages > 1) expect(dots(layer).filter((d) => d.kind === 'pageDot' && d.current).length).toBe(1);
            expect(itemOf(layer, 'page:next')?.event).toEqual(
              pages > 1 && page < pages - 1 ? { type: 'lookPage', page: page + 1 } : undefined,
            );
            expect(itemOf(layer, 'page:prev')?.event).toEqual(
              page > 0 ? { type: 'lookPage', page: page - 1 } : undefined,
            );
          }
        },
      );

      it('keeps the arrows, the dots and the cards where they are as the page changes and as keys come and go', () => {
        setLocale(locale);
        const catalogue = syntheticCatalogue({ [tab]: 13 });
        const layers = [0, 1, 2].flatMap((page) =>
          [true, false].map((keys) => lookView(tab, page, size, safe, bought(withKeys, keys), worlds, catalogue)),
        );
        const [first] = layers;
        if (!first) throw new Error('no layer');
        const middle = layers[2];
        for (const id of ['page:prev', 'page:next']) {
          const rects = layers.flatMap((l) => itemOf(l, id)?.rect ?? []);
          for (const r of rects) expect(r).toEqual(rects[0]);
        }
        expect(dots(layers[0] ?? first).map((d) => d.at)).toEqual(dots(middle ?? first).map((d) => d.at));
        const cardRects = (l: MenuLayer): Rect[] => l.items.filter((i) => i.id.startsWith('skin:')).map((i) => i.rect);
        expect(cardRects(layers[2] ?? first)).toEqual(cardRects(first));
      });

      it('keeps the pager 8 dp off the title and the key counter, and the counter off the title', () => {
        setLocale(locale);
        const layer = lookView(tab, 1, size, safe, withKeys, worlds, syntheticCatalogue({ [tab]: 13 }));
        const prev = itemOf(layer, 'page:prev')?.rect;
        const next = itemOf(layer, 'page:next')?.rect;
        const title = itemOf(layer, 'title')?.rect;
        const total = itemOf(layer, 'total')?.rect;
        if (!prev || !next || !title || !total) throw new Error('missing item');
        expect(prev.x - (title.x + title.width)).toBeGreaterThanOrEqual(MENU_GAP - 0.001);
        expect(total.x - (next.x + next.width)).toBeGreaterThanOrEqual(MENU_GAP - 0.001);
        for (const rect of [prev, next]) {
          expect(rect.width).toBeGreaterThanOrEqual(MIN_TARGET);
          expect(apart(rect, total)).toBe(true);
          expect(apart(rect, title)).toBe(true);
        }
      });

      it('has the round arrow look the map has, and the cards no less height with pages than without', () => {
        const paged = lookView(tab, 0, size, safe, freshProgress(), worlds, syntheticCatalogue({ [tab]: 13 }));
        const single = lookView(tab, 0, size, safe, freshProgress(), worlds, syntheticCatalogue({ [tab]: 3 }));
        expect(itemOf(paged, 'page:next')?.look).toBe('round');
        const heights = (l: MenuLayer): number[] =>
          l.items.filter((i) => i.id.startsWith('skin:')).map((i) => i.rect.height);
        expect(heights(paged)[0]).toBe(heights(single)[0]);
      });

      it('wears a thing from the second page with a tap on it, and turns the page with a tap on the arrow', () => {
        const catalogue = syntheticCatalogue({ [tab]: 13 });
        const view = menuView(
          { screen: 'look', tab, page: 1 },
          worlds,
          freshProgress(),
          size,
          safe,
          false,
          '',
          catalogue,
        );
        const card = itemOf(view.base, `skin:${tab}-${String(LOOK_CARDS[tab] + 1)}`);
        const arrow = itemOf(view.base, 'page:next');
        if (!card || !arrow) throw new Error('missing item');
        expect(tapEvent(view, centre(card.rect))).toEqual({
          type: 'wear',
          id: `${tab}-${String(LOOK_CARDS[tab] + 1)}`,
        });
        expect(tapEvent(view, centre(arrow.rect))).toEqual({ type: 'lookPage', page: 2 });
      });

      it('shows the last page for a page beyond it', () => {
        const catalogue = syntheticCatalogue({ [tab]: 13 });
        const layer = lookView(tab, 99, size, safe, freshProgress(), worlds, catalogue);
        expect(idsOf(layer, 'skin:').length).toBe(13 - 2 * LOOK_CARDS[tab]);
        expect(itemOf(layer, 'page:next')).toBeUndefined();
      });
    });
  });
});

describe.each(LOCALES)('the look screen in %s at its edges', (locale) => {
  describe.each(SCREENS)('on $name', ({ size, safe }) => {
    const rectsOf = (layer: MenuLayer, ids: readonly string[]): (Rect | undefined)[] =>
      ids.map((id) => itemOf(layer, id)?.rect);

    it.each(LOOK_TABS)('shows an empty %s tab with its tabs and no cards, arrows or dots', (tab) => {
      setLocale(locale);
      const layer = lookView(tab, 0, size, safe, freshProgress(), worlds, syntheticCatalogue({}));
      expect(idsOf(layer, 'skin:')).toEqual([]);
      expect(idsOf(layer, 'page:')).toEqual([]);
      expect(dots(layer)).toEqual([]);
      expect(idsOf(layer, 'tab:')).toEqual(LOOK_TABS.map((id) => `tab:${id}`));
    });

    it('keeps the arrows still for no keys, some keys and the pack of all keys', () => {
      setLocale(locale);
      const catalogue = syntheticCatalogue({ head: 13 });
      const progresses = [
        freshProgress(),
        { ...freshProgress(), packs: ['keys_1'] },
        { ...freshProgress(), packs: ['keys_1', 'keys_3'] },
        { ...freshProgress(), packs: [ALL_KEYS_PACK] },
      ];
      const [first, ...rest] = progresses.map((p) =>
        rectsOf(lookView('head', 1, size, safe, p, worlds, catalogue), ['page:prev', 'page:next']),
      );
      expect(first?.every((r) => r !== undefined)).toBe(true);
      for (const rects of rest) expect(rects).toEqual(first);
    });

    it('leaves the pager where it is when the language changes', () => {
      const catalogue = syntheticCatalogue({ head: 13 });
      const at = (l: Locale): (Rect | undefined)[] => {
        setLocale(l);
        return rectsOf(lookView('head', 1, size, safe, freshProgress(), worlds, catalogue), ['page:prev', 'page:next']);
      };
      expect(at('en')).toEqual(at('pl'));
    });

    it('keeps the four colours on every page of the hairstyles, where they were, each at least 48 dp wide', () => {
      setLocale(locale);
      const catalogue = syntheticCatalogue({ hair: 13 });
      const colours = (page: number): Rect[] =>
        lookView('hair', page, size, safe, freshProgress(), worlds, catalogue)
          .items.filter((i) => i.id.startsWith('colour:'))
          .map((i) => i.rect);
      const first = colours(0);
      expect(first.length).toBe(4);
      for (const page of [1, 2]) expect(colours(page)).toEqual(first);
      for (const r of first) {
        expect(r.width).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(r.height).toBeGreaterThanOrEqual(MIN_TARGET);
      }
    });

    it('fits the tab names of the language in a tab, 4 tabs to a panel', () => {
      setLocale(locale);
      const layout = lookLayout(size, safe, { tab: 'head', colours: 4, tabs: 4, pages: 2 });
      const longest = Math.max(...LOOK_TABS.map((id) => t(`look.${id}`).length));
      for (const tab of layout.tabs) expect(longest * 17 * 0.65).toBeLessThanOrEqual(tab.width);
    });
  });
});
