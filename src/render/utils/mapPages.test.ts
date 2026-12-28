import { describe, expect, it } from 'vitest';
import { SWIPE, swipeOffset, swipeStep } from './mapPages';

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
