import { describe, expect, it } from 'vitest';
import { freshProgress, type WorldDef } from '../../core';
import { TEASER } from '../../content/teaser';
import { WORLDS } from '../../content/worlds';
import { TEST_WORLD } from '../testFixtures';
import { UI } from '../theme';
import type { MenuItem, MenuLayer } from '../ui/types';
import { MIN_TARGET, PAGER, type Rect } from './layout';
import { mapCardCount, mapPageCount } from './mapPages';
import { menuView, tapEvent } from './menuView';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const SIDE_NOTCHES = { top: 0, right: 59, bottom: 21, left: 59 };
const NOTCHED = { top: 24, right: 0, bottom: 16, left: 48 };
const SCREENS = [
  { name: '568 dp', size: { width: 568, height: 320 }, insets: NO_INSETS },
  { name: '568 dp with side notches', size: { width: 568, height: 320 }, insets: SIDE_NOTCHES },
  { name: '640 dp', size: { width: 640, height: 360 }, insets: NO_INSETS },
  { name: '640 dp notched', size: { width: 640, height: 360 }, insets: NOTCHED },
  { name: '844 dp', size: { width: 844, height: 390 }, insets: NO_INSETS },
  { name: '844 dp notched', size: { width: 844, height: 390 }, insets: NOTCHED },
] as const;

const worldsOf = (count: number): WorldDef[] =>
  Array.from({ length: count }, (_, i) => ({
    ...TEST_WORLD,
    id: `w${String(i + 1)}`,
    order: i + 1,
    unlock: { minStars: 0 },
  }));

const isCard = (item: MenuItem): boolean => item.id.startsWith('world:') || item.id === 'soon';
const isArrow = (item: MenuItem): boolean => item.id.startsWith('page:');
const withLip = (rect: Rect): Rect => ({ ...rect, height: rect.height + UI.lip });
const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const dotBoxes = (layer: MenuLayer): Rect[] =>
  layer.icons.flatMap((icon) => {
    if (icon.kind !== 'pageDot') return [];
    const reach = (icon.current ? PAGER.dot.current : PAGER.dot.other) + PAGER.dot.line / 2;
    return [{ x: icon.at.x - reach, y: icon.at.y - reach, width: 2 * reach, height: 2 * reach }];
  });

describe.each(SCREENS)('the paged world map on $name', ({ size, insets }) => {
  describe.each([4, 5, 8, 12])('with %i cards', (count) => {
    const worlds = worldsOf(count - 1);
    const pages = mapPageCount(count);
    const layers = Array.from(
      { length: pages },
      (_, page) => menuView({ screen: 'worldMap', page }, worlds, freshProgress(), size, insets, true).base,
    );

    it('deals the cards out three to a page, in order', () => {
      const ids = layers.map((layer) => layer.items.filter(isCard).map((item) => item.id));
      expect(ids.flat()).toEqual([...worlds.map((w) => `world:${w.id}`), 'soon']);
      expect(ids.slice(0, -1).every((page) => page.length === 3)).toBe(true);
    });

    it('keeps cards, arrows, dots and header apart and inside the safe area on every page', () => {
      for (const layer of layers) {
        const boxes = [
          ...layer.items.map((item) =>
            isCard(item) || isArrow(item) || item.id === 'back' ? withLip(item.rect) : item.rect,
          ),
          ...dotBoxes(layer),
        ];
        boxes.forEach((box, i) => {
          expect(box.x).toBeGreaterThanOrEqual(insets.left);
          expect(box.y).toBeGreaterThanOrEqual(insets.top);
          expect(box.x + box.width).toBeLessThanOrEqual(size.width - insets.right);
          expect(box.y + box.height).toBeLessThanOrEqual(size.height - insets.bottom);
          for (const other of boxes.slice(i + 1)) {
            // neighbouring dots may touch once there are very many pages
            if (box.width < 24 && other.width < 24) continue;
            expect(apart(box, other)).toBe(true);
          }
        });
      }
    });

    it('keeps every page the same card size and left-aligned', () => {
      const first = layers[0]?.items.filter(isCard).map((item) => item.rect) ?? [];
      for (const layer of layers) {
        const rects = layer.items.filter(isCard).map((item) => item.rect);
        expect(rects).toEqual(first.slice(0, rects.length));
      }
    });

    it('never moves the arrows and leaves out the one that leads nowhere', () => {
      const seen = new Map<string, Rect>();
      layers.forEach((layer, page) => {
        const arrows = layer.items.filter(isArrow);
        expect(arrows.map((a) => a.id)).toEqual([
          ...(page > 0 ? ['page:prev'] : []),
          ...(page < pages - 1 ? ['page:next'] : []),
        ]);
        for (const arrow of arrows) {
          expect(Math.min(arrow.rect.width, arrow.rect.height)).toBeGreaterThanOrEqual(MIN_TARGET);
          expect(arrow.rect).toEqual(seen.get(arrow.id) ?? arrow.rect);
          seen.set(arrow.id, arrow.rect);
          const side = arrow.id === 'page:prev' ? -1 : 1;
          expect(arrow.rect.x + arrow.rect.width / 2).toBe(size.width / 2 + side * 92);
          expect(arrow.event).toEqual({ type: 'mapPage', page: page + side });
          expect(arrow.look).toBe('round');
        }
      });
    });

    it('marks the current page among centred dots', () => {
      layers.forEach((layer, page) => {
        const dots = layer.icons.filter((icon) => icon.kind === 'pageDot');
        expect(dots.map((dot) => dot.current)).toEqual(dots.map((_, i) => i === page));
        expect(dots).toHaveLength(pages);
        expect(((dots[0]?.at.x ?? 0) + (dots.at(-1)?.at.x ?? 0)) / 2).toBeCloseTo(size.width / 2, 9);
      });
    });

    it('keeps the "?" of the new-world card inside its frame', () => {
      const sign = layers.at(-1)?.items.find((item) => item.id === 'soon')?.texts[0];
      if (!sign) throw new Error('no sign');
      expect(sign.box.height - sign.size * 1.35).toBeGreaterThanOrEqual(8);
      expect(sign.size).toBeLessThanOrEqual(56);
    });

    it('connects only the cards that are there', () => {
      for (const layer of layers) {
        const cards = layer.items.filter(isCard).length;
        expect(layer.icons.filter((icon) => icon.kind === 'dot')).toHaveLength(2 * (cards - 1));
      }
    });
  });
});

describe('page dots with very many pages', () => {
  it('draw closer together so they never reach the arrows', () => {
    const { base } = menuView(
      { screen: 'worldMap', page: 0 },
      worldsOf(60),
      freshProgress(),
      { width: 568, height: 320 },
      NO_INSETS,
    );
    const next = base.items.find((item) => item.id === 'page:next')?.rect;
    const dots = dotBoxes(base);
    expect(dots).toHaveLength(20);
    for (const dot of dots) {
      expect(dot.x + dot.width).toBeLessThan(next?.x ?? 0);
      expect(dot.x).toBeGreaterThan(568 - (next?.x ?? 0));
    }
  });
});

describe('the measures of the mockup', () => {
  it.each([
    { width: 568, height: 320, card: [173.33, 170] },
    { width: 640, height: 360, card: [197.33, 210] },
    { width: 844, height: 390, card: [236, 240] },
  ])('gives $width x $height cards of $card and the pager 8 dp below their lip', ({ width, height, card }) => {
    const { base } = menuView(
      { screen: 'worldMap', page: 0 },
      worldsOf(4),
      freshProgress(),
      { width, height },
      NO_INSETS,
    );
    const rect = base.items.find(isCard)?.rect;
    const next = base.items.find(isArrow)?.rect;
    expect(rect?.width).toBeCloseTo(card[0] ?? 0, 2);
    expect(rect?.height).toBe(card[1]);
    expect(next?.y).toBe(height - 8 - UI.lip - 48);
    expect((next?.y ?? 0) - ((rect?.y ?? 0) + (rect?.height ?? 0) + UI.lip)).toBe(8);
  });
});

describe('the pager and the card limits', () => {
  const map = (cards: number, size: { width: number; height: number }): MenuLayer =>
    menuView({ screen: 'worldMap', page: 0 }, worldsOf(cards), freshProgress(), size, NO_INSETS).base;

  it('appears only above three cards', () => {
    const size = { width: 844, height: 390 };
    expect(map(3, size).items.filter(isArrow)).toEqual([]);
    expect(dotBoxes(map(3, size))).toEqual([]);
    expect(map(4, size).items.filter(isArrow)).toHaveLength(1);
  });

  it('spaces the dots 22 dp apart at the height of the arrow centres', () => {
    const layer = map(12, { width: 844, height: 390 });
    const arrow = layer.items.find(isArrow)?.rect;
    const dots = layer.icons.flatMap((icon) => (icon.kind === 'pageDot' ? [icon.at] : []));
    expect(dots.map((dot) => dot.x - (dots[0]?.x ?? 0))).toEqual([0, 22, 44, 66]);
    expect(new Set(dots.map((dot) => dot.y))).toEqual(new Set([(arrow?.y ?? 0) + (arrow?.height ?? 0) / 2]));
  });

  it.each([
    { width: 568, height: 320, gap: 16 },
    { width: 844, height: 390, gap: 26 },
  ])('leaves $gap dp between the cards on $width dp', ({ width, height, gap }) => {
    const [first, second] = map(4, { width, height }).items.filter(isCard);
    expect((second?.rect.x ?? 0) - ((first?.rect.x ?? 0) + (first?.rect.width ?? 0))).toBeCloseTo(gap, 9);
  });

  it('never makes a card larger than 236 x 260 dp', () => {
    const rect = map(4, { width: 1280, height: 800 }).items.find(isCard)?.rect;
    expect(rect).toMatchObject({ width: 236, height: 260 });
  });
});

describe('a page that is not shown', () => {
  const worlds = worldsOf(5);
  const size = { width: 844, height: 390 };
  const view = (page: number): ReturnType<typeof menuView> =>
    menuView({ screen: 'worldMap', page }, worlds, freshProgress(), size, NO_INSETS);

  it('has no items to hit: the same spot opens the world of the page on screen', () => {
    const at = view(0).base.items.find(isCard)?.rect;
    if (!at) throw new Error('no card');
    const point = { x: at.x + 1, y: at.y + 1 };
    expect(tapEvent(view(0), point)).toEqual({ type: 'world', worldId: 'w1' });
    expect(tapEvent(view(1), point)).toEqual({ type: 'world', worldId: 'w4' });
    expect(
      view(1)
        .base.items.filter(isCard)
        .map((i) => i.id),
    ).toEqual(['world:w4', 'world:w5']);
  });

  it('is replaced by the nearest real page when the number is out of range', () => {
    expect(view(9)).toEqual(view(1));
    expect(view(-1)).toEqual(view(0));
  });
});

describe.each(SCREENS)('the world map with the four worlds and the new-world card on $name', ({ size, insets }) => {
  const pages = mapPageCount(mapCardCount(WORLDS, TEASER));
  const items = Array.from(
    { length: pages },
    (_, page) => menuView({ screen: 'worldMap', page }, WORLDS, freshProgress(), size, insets, TEASER).base.items,
  ).flat();
  const cards = items.filter(isCard);

  it('shows five cards on two pages, the rainbow and the new-world card on the second', () => {
    expect(pages).toBe(2);
    expect(cards.map((c) => c.id)).toEqual(['world:w1', 'world:w2', 'world:w3', 'world:w4', 'soon']);
  });

  it('writes the names in 15 or 20 dp and "Coming soon" on one line', () => {
    const [card] = cards;
    const soon = items.find((i) => i.id === 'soon');
    expect(soon?.texts.at(-1)?.maxLines).toBe(1);
    expect(card?.texts[0]?.size).toBe((card?.rect.width ?? 0) >= 160 ? 20 : 15);
  });

  it('makes only the four worlds tappable', () => {
    expect(cards.map((c) => c.event !== undefined)).toEqual([true, true, true, true, false]);
  });
});
