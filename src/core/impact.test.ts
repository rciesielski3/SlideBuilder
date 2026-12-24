import { describe, expect, it } from 'vitest';
import { rideDraft } from './draft';
import { impactOf, lowestPoint } from './impact';
import { standingPose, type Ragdoll } from './ragdoll';

describe('the impact of a fall', () => {
  const run = rideDraft({ pieces: ['straight', 'straight', 'straight', 'straight', 'straight', 'curve-down'] });
  const crash = run?.crash;
  if (!crash) throw new Error('expected a ragdoll');

  it('measures the lowest point of a standing rider as its feet on the ground', () => {
    expect(lowestPoint(standingPose({ x: 0, y: 1 }))).toBeCloseTo(1, 1);
  });

  it('finds the first frame that reaches the ground, after the rider was in the air', () => {
    const hit = impactOf(crash);
    if (!hit) throw new Error('expected an impact');
    const first = crash.frames[0];
    if (!first) throw new Error('expected frames');
    expect(lowestPoint(first.pose)).toBeGreaterThan(crash.groundY + 0.03);
    expect(hit.t).toBeGreaterThan(0);
    expect(hit.y).toBe(crash.groundY);
    const before = crash.frames.filter((frame) => frame.t < hit.t);
    expect(before.every((frame) => lowestPoint(frame.pose) > crash.groundY + 0.03)).toBe(true);
  });

  it('counts a part within 3 cm of the ground as touching it, and one further up as still in the air', () => {
    const frameAt = (t: number, feet: number): Ragdoll['frames'][number] => ({
      t,
      pose: { ...standingPose({ x: 2, y: crash.groundY + feet }) },
    });
    const ragdoll = (feet: number): Ragdoll => ({ ...crash, frames: [frameAt(0.1, 1), frameAt(0.2, feet)] });
    expect(impactOf(ragdoll(0.02))?.t).toBe(0.2);
    expect(impactOf(ragdoll(0.04))).toBeUndefined();
  });

  it('gives no impact for a ragdoll that never reaches the ground', () => {
    const floating: Ragdoll = { ...crash, groundY: -1000 };
    expect(impactOf(floating)).toBeUndefined();
  });
});
