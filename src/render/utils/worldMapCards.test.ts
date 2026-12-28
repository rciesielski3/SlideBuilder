import { describe, expect, it } from 'vitest';
import { freshProgress } from '../../core';
import { TEASER } from '../../content/teaser';
import { WORLDS } from '../../content/worlds';
import { MIN_TARGET } from './layout';
import { menuView } from './menuView';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  { name: '568 dp', size: { width: 568, height: 320 }, insets: NO_INSETS },
  {
    name: '568 dp with side notches',
    size: { width: 568, height: 320 },
    insets: { top: 0, right: 59, bottom: 21, left: 59 },
  },
  { name: '640 dp', size: { width: 640, height: 360 }, insets: NO_INSETS },
  { name: '640 dp notched', size: { width: 640, height: 360 }, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
  { name: '844 dp', size: { width: 844, height: 390 }, insets: NO_INSETS },
  { name: '844 dp notched', size: { width: 844, height: 390 }, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
] as const;

describe.each(SCREENS)('the world map with the three worlds and the new-world card on $name', ({ size, insets }) => {
  const items = menuView({ screen: 'worldMap' }, WORLDS, freshProgress(), size, insets, TEASER).base.items;
  const cards = items.filter((i) => i.id.startsWith('world:') || i.id === 'soon');

  it('shows four cards, the last one the new-world card', () => {
    expect(cards.map((c) => c.id)).toEqual(['world:w1', 'world:w2', 'world:w3', 'soon']);
  });

  it('keeps the cards in one row, apart from each other and inside the safe area', () => {
    cards.forEach((card, i) => {
      const next = cards[i + 1];
      expect(card.rect.x).toBeGreaterThanOrEqual(insets.left);
      expect(card.rect.x + card.rect.width).toBeLessThanOrEqual(size.width - insets.right);
      expect(card.rect.y + card.rect.height).toBeLessThanOrEqual(size.height - insets.bottom);
      if (next) expect(next.rect.x - (card.rect.x + card.rect.width)).toBeGreaterThanOrEqual(16);
    });
    expect(new Set(cards.map((c) => c.rect.y)).size).toBe(1);
  });

  it('keeps every card a comfortable tap target and the header buttons where they were', () => {
    for (const card of cards) {
      expect(Math.min(card.rect.width, card.rect.height)).toBeGreaterThanOrEqual(MIN_TARGET);
    }
    const back = items.find((i) => i.id === 'back');
    expect(back?.rect.width).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(back?.rect.height).toBeGreaterThanOrEqual(MIN_TARGET);
  });

  it('shrinks the names and lets "Coming soon" take two lines only when the cards are narrower than 130 dp', () => {
    const [card] = cards;
    const soon = items.find((i) => i.id === 'soon');
    const width = card?.rect.width ?? 0;
    expect(soon?.texts.at(-1)?.maxLines).toBe(width < 130 ? 2 : 1);
    expect(card?.texts[0]?.size).toBe(width >= 160 ? 20 : width >= 130 ? 15 : width >= 110 ? 13 : 12);
  });

  it('makes only the three worlds tappable', () => {
    expect(cards.map((c) => c.event !== undefined)).toEqual([true, true, true, false]);
  });
});
