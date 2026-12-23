import { describe, expect, it } from 'vitest';
import { TOWER, TOWER_OUTLINE_DP, TOWER_REF_SCALE, textureHeightM, towerBox, towerPlacement } from './tower';

describe('tower geometry', () => {
  it('keeps the whole ladder left of the near posts', () => {
    const ladderRightTop = TOWER.ladderTopX + TOWER.ladderGap;
    expect(ladderRightTop).toBeLessThan(TOWER.nearLeftX - TOWER.postWidth / 2);
  });

  it('leaves a visible gap between every far post and the near posts around it', () => {
    const near = [TOWER.nearLeftX, TOWER.nearRightX].map((x) => [x - TOWER.postWidth / 2, x + TOWER.postWidth / 2]);
    for (const x of [TOWER.nearLeftX, TOWER.nearRightX].map((n) => n + TOWER.farShift)) {
      const [lo, hi] = [x - TOWER.farWidth / 2, x + TOWER.farWidth / 2];
      for (const [nl = 0, nr = 0] of near) {
        const gap = Math.max(nl - hi, lo - nr);
        expect(gap * TOWER_REF_SCALE).toBeGreaterThan(2 * TOWER_OUTLINE_DP);
      }
    }
  });

  it('keeps the top rail low, about half of the former 0.8 m', () => {
    expect(TOWER.railRise).toBe(0.4);
  });

  it('shifts the far posts right and keeps the rail above the platform', () => {
    expect(TOWER.farShift).toBeGreaterThan(0);
    expect(TOWER.railRise).toBeGreaterThan(TOWER.platformTop);
  });

  it('boxes the ladder foot, the far posts and the rail with a margin', () => {
    const box = towerBox(8);
    const ladderFoot = TOWER.ladderTopX - TOWER.ladderSlope * 8;
    expect(box.left).toBeLessThan(ladderFoot);
    expect(box.left + box.width).toBeGreaterThan(TOWER.nearRightX + TOWER.farShift + TOWER.postWidth / 2);
    expect(box.top).toBeGreaterThan(TOWER.railRise);
    expect(box.height).toBeCloseTo(box.top + 8);
  });

  it('rounds the texture height up to whole steps', () => {
    expect(textureHeightM(0.2)).toBe(4);
    expect(textureHeightM(4)).toBe(4);
    expect(textureHeightM(4.1)).toBe(8);
  });

  it('keeps outlines at least 1.5 physical pixels wide at long-track scales and not bloated at the build maximum', () => {
    const outline = (dpPerMetre: number, ratio: number): number =>
      TOWER_OUTLINE_DP * (dpPerMetre / TOWER_REF_SCALE) * ratio;
    expect(outline(12, 2.6)).toBeGreaterThanOrEqual(1.5);
    expect(outline(48, 1)).toBeLessThanOrEqual(3.5);
  });
});

describe('tower placement', () => {
  const box = towerBox(8);
  const place = (viewScale: number, texel = 2): ReturnType<typeof towerPlacement> =>
    towerPlacement({ x: 3, y: 10 }, 4, box, viewScale, texel, 8 * TOWER_REF_SCALE * texel);

  it('puts the texture corner so the first node lands on the near right post', () => {
    expect(place(20).corner).toEqual({ x: 3 + box.left, y: 10 + box.top });
  });

  it('scales the texture so a metre in it is a metre in the view', () => {
    const { scale } = place(20, 2);
    expect(scale * TOWER_REF_SCALE * 2).toBeCloseTo(20);
  });

  it('crops the posts at the ground line', () => {
    const { cropHeight } = place(20, 2);
    expect(cropHeight).toBe(Math.ceil((box.top + 6) * TOWER_REF_SCALE * 2));
  });

  it('never crops below the texture', () => {
    const tall = towerPlacement({ x: 0, y: 100 }, 0, box, 20, 2, 500);
    expect(tall.cropHeight).toBe(500);
  });
});
