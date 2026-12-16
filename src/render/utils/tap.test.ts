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
