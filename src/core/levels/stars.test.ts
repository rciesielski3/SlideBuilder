import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE, simulateRide, type RideResult } from '../ride';
import { buildTrack, TRACK_START } from '../track';
import type { Goal, LevelDef } from './schema';
import { evaluateStars } from './stars';

const finishedRide = simulateRide(
  buildTrack({ ...TRACK_START, pieces: ['straight', 'curve-down', 'straight'] }),
  DEFAULT_RIDE,
);
const landing = { result: 'landed', impactSpeed: 5, impactAngle: 1, airtime: 0.4 } as const;

const rideWith = (over: Partial<RideResult> = {}): RideResult => ({
  ...finishedRide,
  outcome: 'finished',
  dismount: landing,
  ...over,
});

const levelOf = (second: Goal, third: Goal = { type: 'minScore', value: 100 }): LevelDef => ({
  id: 't',
  name: 't',
  budget: 3,
  stars: [{ type: 'finish' }, second, third],
  reference: [],
});

const secondGoalMet = (goal: Goal, ride: RideResult, score = 0): boolean =>
  evaluateStars(levelOf(goal), ride, score).goals[1] ?? false;

describe('evaluateStars goal boundaries', () => {
  it('meets minHops at exactly the required hop count only', () => {
    const hop = { takeoffT: 0, landingT: 1, airtime: 1 };
    const goal: Goal = { type: 'minHops', value: 2 };
    expect(secondGoalMet(goal, rideWith({ hops: [hop, hop] }))).toBe(true);
    expect(secondGoalMet(goal, rideWith({ hops: [hop] }))).toBe(false);
  });

  it('meets minTopSpeed when the speed shows the goal in km/h, and not one km/h below', () => {
    const goal: Goal = { type: 'minTopSpeed', value: 8.5 };
    expect(secondGoalMet(goal, rideWith({ topSpeed: 8.5 }))).toBe(true);
    expect(secondGoalMet(goal, rideWith({ topSpeed: 8.49 }))).toBe(true);
    expect(secondGoalMet(goal, rideWith({ topSpeed: 8.4 }))).toBe(false);
  });

  it('meets maxTime at exactly the limit and fails just above it', () => {
    const goal: Goal = { type: 'maxTime', value: 3 };
    expect(secondGoalMet(goal, rideWith({ time: 3 }))).toBe(true);
    expect(secondGoalMet(goal, rideWith({ time: 3.01 }))).toBe(false);
  });

  it('meets minScore at exactly the threshold only', () => {
    const goal: Goal = { type: 'minScore', value: 300 };
    expect(secondGoalMet(goal, rideWith(), 300)).toBe(true);
    expect(secondGoalMet(goal, rideWith(), 299)).toBe(false);
  });

  it('meets landOnFeet only when the dismount landed', () => {
    const goal: Goal = { type: 'landOnFeet' };
    expect(secondGoalMet(goal, rideWith())).toBe(true);
    expect(secondGoalMet(goal, rideWith({ dismount: { ...landing, result: 'fell' } }))).toBe(false);
  });
});

describe('evaluateStars ride time', () => {
  const track = buildTrack({ ...TRACK_START, pieces: ['straight'] });
  const lastSampleT = (ride: RideResult): number => ride.samples[ride.samples.length - 1]?.t ?? NaN;

  it('ends the ride time at the landing for a landed dismount', () => {
    const landed = simulateRide(track, DEFAULT_RIDE);
    expect(landed.dismount?.result).toBe('landed');
    expect(landed.time).toBeCloseTo(lastSampleT(landed), 1);
  });

  it('ends the ride time at the track end for a fall', () => {
    const fell = simulateRide(track, { ...DEFAULT_RIDE, gravity: 30 });
    expect(fell.dismount?.result).toBe('fell');
    expect(fell.time).toBeCloseTo(lastSampleT(fell), 1);
  });
});

describe('evaluateStars stars', () => {
  const level = levelOf({ type: 'minTopSpeed', value: 8 }, { type: 'minScore', value: 300 });

  it('awards three stars when every goal is met', () => {
    expect(evaluateStars(level, rideWith({ topSpeed: 9 }), 300)).toEqual({ goals: [true, true, true], stars: 3 });
  });

  it('counts only the leading met goals when a later goal is met but an earlier one is not', () => {
    expect(evaluateStars(level, rideWith({ topSpeed: 7 }), 500)).toEqual({ goals: [true, false, true], stars: 1 });
  });

  it('awards two stars when only the score goal is missed', () => {
    expect(evaluateStars(level, rideWith({ topSpeed: 9 }), 299).stars).toBe(2);
  });

  it('awards no stars and no goals for an unfinished ride', () => {
    const result = evaluateStars(level, rideWith({ outcome: 'stalled', topSpeed: 20 }), 999);
    expect(result).toEqual({ goals: [false, false, false], stars: 0 });
  });

  it('still earns the first star when the rider falls at the end', () => {
    const fell = rideWith({ dismount: { ...landing, result: 'fell' }, topSpeed: 1 });
    expect(evaluateStars(level, fell, 0)).toEqual({ goals: [true, false, false], stars: 1 });
  });

  it('gives identical results for identical input', () => {
    const ride = rideWith({ topSpeed: 9 });
    expect(evaluateStars(level, ride, 310)).toEqual(evaluateStars(level, ride, 310));
  });
});
