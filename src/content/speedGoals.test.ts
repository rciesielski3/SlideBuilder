import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE, simulateRide, type RideResult } from '../core/ride';
import { evaluateStars } from '../core/levels';
import { toKmh } from '../core/utils/speed';
import { buildTrack, TRACK_START } from '../core/track';
import { WORLDS } from './worlds';

const finished = simulateRide(buildTrack({ ...TRACK_START, pieces: ['straight', 'curve-down'] }), DEFAULT_RIDE);
const EPS = 1e-6;

const speedGoals = WORLDS.flatMap((world) =>
  world.levels.flatMap((level) =>
    level.stars.flatMap((goal, index) =>
      goal.type === 'minTopSpeed' ? [{ name: `${level.id} star ${String(index + 1)}`, level, index, goal }] : [],
    ),
  ),
);

const goalMetAt = (level: (typeof speedGoals)[number]['level'], index: number, topSpeed: number): boolean => {
  const ride: RideResult = { ...finished, outcome: 'finished', topSpeed };
  return evaluateStars(level, ride, Number.MAX_SAFE_INTEGER).goals[index] ?? false;
};

describe('speed goals compare in the unit shown on screen', () => {
  it('covers at least one speed goal', () => {
    expect(speedGoals.length).toBeGreaterThan(0);
  });

  it.each(speedGoals)(
    '$name: the gauge showing the goal earns it, one km/h less does not',
    ({ level, index, goal }) => {
      const shown = toKmh(goal.value);
      const lowestForShown = (shown - 0.5) / 3.6 + EPS;
      const highestForOneLess = (shown - 0.5) / 3.6 - EPS;
      expect(toKmh(lowestForShown)).toBe(shown);
      expect(goalMetAt(level, index, lowestForShown)).toBe(true);
      expect(toKmh(highestForOneLess)).toBe(shown - 1);
      expect(goalMetAt(level, index, highestForOneLess)).toBe(false);
    },
  );
});
