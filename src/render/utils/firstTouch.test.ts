import { describe, expect, it } from 'vitest';
import { impactOf, lowestPoint, RIDER_PARTS, type Ragdoll, type RagdollPose } from '../../core';
import { RECORDED, recordedRun } from '../recordedRides';
import { firstTouchOf } from './firstTouch';

describe('firstTouchOf', () => {
  it('is the ground impact for a rider that falls straight to the ground', () => {
    const { crash, nodes } = recordedRun('flewOff');
    if (!crash) throw new Error('expected a ragdoll');
    const impact = impactOf(crash)?.t ?? NaN;
    const touch = firstTouchOf(crash, nodes) ?? NaN;
    expect(touch).toBeLessThanOrEqual(impact);
    expect(touch).toBeGreaterThanOrEqual(impact - 0.1);
  });

  it('is the hit on the slide for a rider thrown off its middle, seconds before the ground', () => {
    const { crash, nodes } = recordedRun('flewOffMidSlide');
    if (!crash) throw new Error('expected a ragdoll');
    const touch = firstTouchOf(crash, nodes) ?? NaN;
    expect(touch).toBeGreaterThan(0.3);
    expect(touch).toBeLessThan(0.8);
    expect(impactOf(crash)?.t ?? 0).toBeGreaterThan(1.3);
  });

  it('never comes after the ground impact, on every recorded fall', () => {
    for (const name of Object.keys(RECORDED) as (keyof typeof RECORDED)[]) {
      const { crash, nodes } = recordedRun(name);
      if (!crash) continue;
      const impact = impactOf(crash)?.t;
      const touch = firstTouchOf(crash, nodes);
      if (impact !== undefined) expect(touch ?? Infinity).toBeLessThanOrEqual(impact);
    }
  });

  it('falls back to the ground impact when the rider is never clear of the ground', () => {
    const { crash, nodes } = recordedRun('flewOff');
    if (!crash) throw new Error('expected a ragdoll');
    const buried = { ...crash, groundY: crash.groundY + 100 };
    expect(impactOf(buried)).toBeDefined();
    expect(firstTouchOf(buried, nodes)).toBe(impactOf(buried)?.t);
  });

  describe('on a rider lowered by known gaps above the ground', () => {
    const GROUND = 0;
    const { crash: real } = recordedRun('flewOff');
    const upright = real?.frames[0]?.pose;
    if (!upright) throw new Error('expected a ragdoll');

    const at = (gap: number): RagdollPose => {
      const lift = GROUND + gap - lowestPoint(upright);
      return Object.fromEntries(
        RIDER_PARTS.map((part) => [part, { ...upright[part], y: upright[part].y + lift }]),
      ) as RagdollPose;
    };
    const dropping = (gaps: readonly number[]): Ragdoll => ({
      frames: gaps.map((gap, i) => ({ t: i, pose: at(gap) })),
      end: 'rest',
      groundY: GROUND,
      crashEnd: 10,
    });

    it('counts a gap of a few centimetres as a touch, but not a gap of a hand', () => {
      expect(firstTouchOf(dropping([1, 0.1, 0.04, -0.01]), [])).toBe(2);
    });

    it('counts a touch only after the rider has been clear, the first frame included', () => {
      expect(firstTouchOf(dropping([1, 0.04]), [])).toBe(1);
      expect(firstTouchOf(dropping([0.04, 0.1, 0.04]), [])).toBeUndefined();
    });

    it('is still silent when the rider never gets more than a hand clear of the ground', () => {
      expect(firstTouchOf(dropping([0.1, 0.12, 0.14]), [])).toBeUndefined();
    });
  });
});
