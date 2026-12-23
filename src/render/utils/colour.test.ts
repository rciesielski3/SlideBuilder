import { describe, expect, it } from 'vitest';
import { mix } from './colour';

describe('mix', () => {
  it('returns the ends at 0 and 1', () => {
    expect(mix(0x102030, 0xf0e0d0, 0)).toBe(0x102030);
    expect(mix(0x102030, 0xf0e0d0, 1)).toBe(0xf0e0d0);
  });

  it('blends each channel separately', () => {
    expect(mix(0x000000, 0xff8040, 0.5)).toBe(0x804020);
  });
});
