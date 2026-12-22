import { describe, expect, it } from 'vitest';
import { isTap, TAP_SLOP_PX } from './tap';

const pointer = (wasCanceled: boolean, distance: number): Parameters<typeof isTap>[0] => ({
  wasCanceled,
  getDistance: () => distance,
});

describe('isTap', () => {
  it('accepts a release that stayed within the slop', () => {
    expect(isTap(pointer(false, TAP_SLOP_PX))).toBe(true);
  });

  it('rejects a touch the system cancelled, even without movement', () => {
    expect(isTap(pointer(true, 0))).toBe(false);
  });

  it('rejects a swipe', () => {
    expect(isTap(pointer(false, TAP_SLOP_PX + 1))).toBe(false);
  });
});

describe('isTap on a dense canvas', () => {
  it('measures the slop in dp: half-size zoom doubles the allowed canvas distance', () => {
    expect(isTap(pointer(false, 2 * TAP_SLOP_PX), 0.5)).toBe(true);
    expect(isTap(pointer(false, 2 * TAP_SLOP_PX + 1), 0.5)).toBe(false);
  });
});
