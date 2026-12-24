import { describe, expect, it } from 'vitest';
import { darken, greyscale, mix } from './colour';

describe('mix', () => {
  it('returns the ends at 0 and 1', () => {
    expect(mix(0x102030, 0xf0e0d0, 0)).toBe(0x102030);
    expect(mix(0x102030, 0xf0e0d0, 1)).toBe(0xf0e0d0);
  });

  it('blends each channel separately', () => {
    expect(mix(0x000000, 0xff8040, 0.5)).toBe(0x804020);
  });
});

describe('darken', () => {
  it('moves each channel towards black by the given share', () => {
    expect(darken(0xc8a064, 0.5)).toBe(0x645032);
    expect(darken(0xc8a064, 0)).toBe(0xc8a064);
  });
});

describe('greyscale', () => {
  const grey = (...rgba: number[]): number[] => {
    const data = new Uint8ClampedArray(rgba);
    greyscale(data);
    return [...data];
  };

  it.each([
    ['red', [255, 0, 0, 255], [76, 76, 76, 255]],
    ['green', [0, 255, 0, 255], [150, 150, 150, 255]],
    ['blue', [0, 0, 255, 255], [28, 28, 28, 255]],
    ['white', [255, 255, 255, 255], [255, 255, 255, 255]],
    ['black', [0, 0, 0, 255], [0, 0, 0, 255]],
    ['grey', [128, 128, 128, 255], [128, 128, 128, 255]],
  ])('turns %s into its luma', (_name, colour, expected) => {
    expect(grey(...colour)).toEqual(expected);
  });

  it('keeps the alpha of every pixel', () => {
    expect(grey(255, 0, 0, 128, 0, 255, 0, 0)).toEqual([76, 76, 76, 128, 150, 150, 150, 0]);
  });
});
