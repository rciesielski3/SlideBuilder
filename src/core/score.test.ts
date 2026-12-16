import { describe, expect, it } from 'vitest';
import type { RideResult } from './ride';
import { scoreRide } from './score';

const ride = (outcome: RideResult['outcome']): RideResult => ({
  outcome,
  distance: 10,
  topSpeed: 4,
  time: 3,
  samples: [],
  exitVelocity: { x: 0, y: 0 },
});

describe('scoreRide', () => {
  it('adds a bonus for finishing', () => {
    expect(scoreRide(ride('finished'))).toBe(220);
  });

  it('halves the score after a fly-off', () => {
    expect(scoreRide(ride('flew-off'))).toBe(60);
  });

  it('keeps the base score when stalled', () => {
    expect(scoreRide(ride('stalled'))).toBe(120);
  });
});
