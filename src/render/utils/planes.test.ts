import { describe, expect, it } from 'vitest';
import {
  MAX_TEXTURE_PIXELS,
  PLANES,
  planeTop,
  skyTop,
  skyVisible,
  texelRatio,
  textureSize,
  tileOffset,
  tileScale,
  sunCentre,
} from './planes';

describe('background planes', () => {
  it('lists the planes from the farthest to the stage, following the camera more the nearer they are', () => {
    expect(PLANES.map((p) => p.id)).toEqual(['clouds', 'highClouds', 'farHills', 'nearHills', 'fence', 'stage']);
    const factors = PLANES.filter((p) => p.rise === undefined).map((p) => p.factor);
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

describe('high clouds', () => {
  const spec = PLANES.find((p) => p.id === 'highClouds');
  const screen = 400;
  if (!spec) throw new Error('highClouds missing');

  it('drift past clearly faster than the sky behind them', () => {
    expect(spec.factor).toBeGreaterThanOrEqual(0.25);
    expect(spec.factor).toBeLessThanOrEqual(0.4);
  });

  it('stay out of sight while the horizon is on screen or just leaving it', () => {
    for (const horizon of [100, 300, screen]) {
      expect(skyVisible(spec, skyTop(spec, horizon, screen), screen)).toBe(false);
    }
  });

  it('enter from the top once the horizon is below the screen and sink with it, slower than the ground', () => {
    const a = skyTop(spec, screen + 200, screen);
    const b = skyTop(spec, screen + 400, screen);
    expect(skyVisible(spec, a, screen)).toBe(true);
    expect(b - a).toBeCloseTo(200 * (spec.rise ?? 0));
    expect(b - a).toBeLessThan(200);
  });

  it('keep their texture within the pixel cap at any device ratio', () => {
    const size = { width: spec.periodDp, height: spec.heightDp };
    for (const ratio of [1, 2, 3.5, 5, 8]) {
      const { width, height } = textureSize(size, texelRatio(ratio, spec.quality, size));
      expect(width * height).toBeLessThanOrEqual(MAX_TEXTURE_PIXELS * 1.01);
    }
  });

  it('leave again past the bottom of the screen on a very tall view', () => {
    expect(skyVisible(spec, skyTop(spec, screen + 10_000, screen), screen)).toBe(false);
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

describe('sun placement', () => {
  const screen = { width: 600, height: 360 };
  const top = { anchor: 'top', offset: 100, size: 80 } as const;
  const low = { anchor: 'horizon', offset: 120, size: 100 } as const;
  const lowestY = screen.height - low.size / 2;

  it('stays at a fixed height below the top of the screen, wherever the horizon and the bottom edge are', () => {
    for (const horizon of [240, 320.5, 5000]) {
      expect(sunCentre(top, screen, horizon)).toEqual({ x: 468, y: 100 });
      expect(sunCentre(top, { width: 600, height: 90 }, horizon)).toEqual({ x: 468, y: 100 });
    }
  });

  it('follows the horizon exactly while it is well above the bottom edge', () => {
    expect(sunCentre(low, screen, 240)).toEqual({ x: 468, y: 120 });
    expect(sunCentre(low, screen, 320.5)).toEqual({ x: 468, y: 200.5 });
  });

  it('is held just inside the bottom edge while the horizon is far below the screen', () => {
    expect(sunCentre(low, screen, 900).y).toBe(lowestY);
    expect(sunCentre(low, screen, 5000).y).toBe(lowestY);
  });

  it('eases into moving with the horizon, never faster than the horizon itself', () => {
    const step = 0.5;
    const ys = Array.from({ length: 600 }, (_, i) => sunCentre(low, screen, 300 + i * step).y);
    const moves = ys.slice(1).map((y, i) => y - (ys[i] ?? 0));
    expect(Math.min(...moves)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...moves)).toBeLessThanOrEqual(step);
    const changes = moves.slice(1).map((move, i) => Math.abs(move - (moves[i] ?? 0)));
    expect(Math.max(...changes)).toBeLessThan(0.02);
    expect([moves[0], moves.at(-1)]).toEqual([step, 0]);
  });
});
