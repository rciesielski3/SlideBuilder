import { describe, expect, it } from 'vitest';
import { riderAt } from './replay';
import type { RideResult } from './ride';

const base: RideResult = {
  outcome: 'finished',
  distance: 2,
  topSpeed: 2,
  time: 1,
  samples: [
    { x: 0, y: 0, t: 0, speed: 0 },
    { x: 1, y: 0, t: 0.5, speed: 2 },
    { x: 2, y: 0, t: 1, speed: 2 },
  ],
  exitVelocity: { x: 2, y: 1 },
};

describe('riderAt', () => {
  it('starts at the first sample', () => {
    expect(riderAt(base, 0)).toMatchObject({ x: 0, y: 0 });
  });

  it('clamps negative time to the start', () => {
    expect(riderAt(base, -1)).toMatchObject({ x: 0, y: 0 });
  });

  it('holds the latest sample reached', () => {
    expect(riderAt(base, 0.7)).toMatchObject({ x: 1, y: 0 });
  });

  it('rests at the last sample after a finished or stalled ride', () => {
    expect(riderAt(base, 5)).toMatchObject({ x: 2, y: 0 });
  });

  it('follows a ballistic arc after flying off', () => {
    const p = riderAt({ ...base, outcome: 'flew-off' }, 2, 10);
    expect(p.x).toBeCloseTo(4);
    expect(p.y).toBeCloseTo(1 - 5);
  });

  it('rejects a ride without samples', () => {
    expect(() => riderAt({ ...base, samples: [] }, 0)).toThrow('no samples');
  });
});
