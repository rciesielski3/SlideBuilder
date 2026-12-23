import { describe, expect, it } from 'vitest';
import { PLANES, planeTop, texelRatio, textureSize, tileOffset, tileScale } from './planes';

describe('background planes', () => {
  it('lists the five planes from the farthest to the stage, following the camera more the nearer they are', () => {
    expect(PLANES.map((p) => p.id)).toEqual(['clouds', 'farHills', 'nearHills', 'fence', 'stage']);
    const factors = PLANES.map((p) => p.factor);
    expect(factors).toEqual([...factors].sort((a, b) => a - b));
    expect(PLANES.at(-1)?.factor).toBe(1);
  });

  it('keeps every band above the horizon except the stage, which reaches below it', () => {
    for (const p of PLANES) {
      if (p.id === 'stage') expect(p.heightDp).toBeGreaterThan(p.aboveDp);
      else expect(p.aboveDp).toBeGreaterThanOrEqual(p.heightDp);
    }
  });

  it('anchors each band to the horizon', () => {
    const stage = PLANES.at(-1);
    expect(stage && planeTop(stage, 300)).toBe(286);
  });
});

describe('texel ratio', () => {
  const size = { width: 640, height: 100 };

  it('follows the device ratio times the quality while the texture fits the cap', () => {
    expect(texelRatio(3, 0.5, size)).toBe(1.5);
  });

  it('lowers the ratio until the texture fits the pixel cap', () => {
    const texel = texelRatio(4, 1, size, 160_000);
    expect(texel).toBeCloseTo(Math.sqrt(160_000 / 64_000));
    const { width, height } = textureSize(size, texel);
    expect(width * height).toBeLessThanOrEqual(160_000 * 1.02);
  });
});

describe('tiles', () => {
  it('rounds the texture up and stretches it back to the exact dp size', () => {
    const size = { width: 64, height: 76 };
    const texture = textureSize(size, 2.625);
    expect(texture).toEqual({ width: 168, height: 200 });
    const scale = tileScale(size, texture);
    expect(texture.width * scale.x).toBeCloseTo(size.width);
    expect(texture.height * scale.y).toBeCloseTo(size.height);
  });

  it('moves a locked plane exactly with the camera', () => {
    const texture = { width: 100, height: 10 };
    const a = tileOffset(-30, 1, 0.5, texture);
    const b = tileOffset(-40, 1, 0.5, texture);
    expect((b - a + 100) % 100).toBeCloseTo(20);
  });

  it('moves a slower plane by its share of the camera shift', () => {
    const texture = { width: 1000, height: 10 };
    expect(tileOffset(-10, 0.25, 1, texture) - tileOffset(0, 0.25, 1, texture)).toBeCloseTo(2.5);
  });

  it('wraps the offset into one tile so long tracks and wide views never show an edge', () => {
    const texture = { width: 100, height: 10 };
    for (const anchor of [-1e5, -33, 0, 40, 1e5]) {
      const offset = tileOffset(anchor, 0.6, 0.7, texture);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(100);
    }
  });
});
