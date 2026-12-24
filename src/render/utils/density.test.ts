import { describe, expect, it } from 'vitest';
import { backingSize, dpSize, MAX_BACKING_PIXELS, pixelRatio, ratioOf, toDp } from './density';

const A52 = { width: 914, height: 412 };
const SMALL = { width: 640, height: 360 };
const TABLET = { width: 1280, height: 800 };

describe('pixelRatio', () => {
  it('draws a small screen at its full device ratio when it fits the pixel budget', () => {
    expect(pixelRatio(2.625, SMALL)).toBe(2.625);
  });

  it('draws a 1080p phone a little below native so the canvas stays within the pixel budget', () => {
    const ratio = pixelRatio(2.625, A52);
    expect(ratio).toBeLessThan(2.625);
    expect(ratio).toBeGreaterThan(2);
    expect(A52.width * ratio * A52.height * ratio).toBeLessThanOrEqual(MAX_BACKING_PIXELS + 1);
  });

  it('keeps one pixel per dp on a plain screen', () => {
    expect(pixelRatio(1, A52)).toBe(1);
  });

  it('falls back to 1 for a missing or broken ratio', () => {
    expect(pixelRatio(Number.NaN, A52)).toBe(1);
    expect(pixelRatio(0, A52)).toBe(1);
  });

  it('lowers the ratio on a screen whose full canvas would exceed the pixel budget', () => {
    const ratio = pixelRatio(2, TABLET);
    expect(ratio).toBeLessThan(2);
    expect(ratio).toBeGreaterThan(1);
    expect(TABLET.width * ratio * TABLET.height * ratio).toBeLessThanOrEqual(MAX_BACKING_PIXELS + 1);
  });

  it('never goes below one pixel per dp, even on a huge screen', () => {
    expect(pixelRatio(3, { width: 4000, height: 3000 })).toBe(1);
  });
});

describe('backingSize', () => {
  it('rounds to whole canvas pixels', () => {
    expect(backingSize({ width: 862.857, height: 360 }, 2.625)).toEqual({ width: 2265, height: 945 });
  });
});

describe('zoom conversions', () => {
  const scale = { width: 2265, height: 945, zoom: 1 / 2.625 };

  it('reads the ratio back from the zoom', () => {
    expect(ratioOf(scale)).toBeCloseTo(2.625);
  });

  it('reports the screen size in dp', () => {
    const { width, height } = dpSize(scale);
    expect(width).toBeCloseTo(862.857);
    expect(height).toBeCloseTo(360);
  });

  it('turns a canvas-pixel pointer into dp', () => {
    const { x, y } = toDp({ x: 525, y: 262.5 }, scale);
    expect(x).toBeCloseTo(200);
    expect(y).toBeCloseTo(100);
  });
});
