import { describe, expect, it } from 'vitest';
import { clampPage, pageCount, pageOfCard, SWIPE, swipeOffset, swipeStep } from './mapPages';

describe('swipeOffset', () => {
  it('follows the finger towards a neighbour page', () => {
    expect(swipeOffset(-100, 0, 3)).toBe(-100);
    expect(swipeOffset(100, 2, 3)).toBe(100);
    expect(swipeOffset(100, 1, 3)).toBe(100);
  });

  it('resists where there is no page to reach', () => {
    expect(swipeOffset(100, 0, 3)).toBe(100 * SWIPE.resistance);
    expect(swipeOffset(-100, 2, 3)).toBe(-100 * SWIPE.resistance);
  });
});

describe('swipeStep', () => {
  const width = 600;
  const threshold = width * SWIPE.share;

  it('returns to the page for a movement up to the threshold', () => {
    expect(swipeStep(-threshold, 1, 3, width)).toBe(0);
    expect(swipeStep(threshold, 1, 3, width)).toBe(0);
  });

  it('goes to the neighbour the finger pulls in past the threshold', () => {
    expect(swipeStep(-threshold - 1, 1, 3, width)).toBe(1);
    expect(swipeStep(threshold + 1, 1, 3, width)).toBe(-1);
  });

  it('never leaves the first or the last page outwards', () => {
    expect(swipeStep(width, 0, 3, width)).toBe(0);
    expect(swipeStep(-width, 2, 3, width)).toBe(0);
  });
});

describe('pages of any size', () => {
  it('counts the pages for the cards a page holds, at least one', () => {
    expect([0, 1, 5, 6, 7, 12, 13].map((cards) => pageCount(cards, 6))).toEqual([1, 1, 1, 1, 2, 2, 3]);
    expect([5, 6, 10].map((cards) => pageCount(cards, 5))).toEqual([1, 2, 2]);
  });

  it('keeps a page between the first and the last', () => {
    expect([-1, 0, 1, 2, 9].map((page) => clampPage(page, 13, 6))).toEqual([0, 0, 1, 2, 2]);
    expect(clampPage(3, 0, 6)).toBe(0);
  });

  it('finds the page of a card, the first for a card that is not there', () => {
    expect([0, 5, 6, 11, 12].map((index) => pageOfCard(index, 6))).toEqual([0, 0, 1, 1, 2]);
    expect(pageOfCard(-1, 6)).toBe(0);
  });
});
