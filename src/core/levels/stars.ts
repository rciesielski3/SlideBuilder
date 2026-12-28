import type { RideResult } from '../ride';
import { toKmh } from '../utils/speed';
import type { Goal, LevelDef } from './schema';

export interface StarEvaluation {
  readonly goals: readonly boolean[];
  readonly stars: 0 | 1 | 2 | 3;
}

const isMet = (goal: Goal, ride: RideResult, score: number): boolean => {
  switch (goal.type) {
    case 'finish':
      return true;
    case 'minHops':
      return ride.hops.length >= goal.value;
    case 'minTopSpeed':
      return toKmh(ride.topSpeed) >= toKmh(goal.value);
    case 'landOnFeet':
      return ride.dismount?.result === 'landed';
    case 'maxTime':
      return ride.time <= goal.value;
    case 'minScore':
      return score >= goal.value;
  }
};

export const evaluateStars = (level: LevelDef, ride: RideResult, score: number): StarEvaluation => {
  const finished = ride.outcome === 'finished';
  const goals = level.stars.map((goal) => finished && isMet(goal, ride, score));
  const leading = goals.findIndex((met) => !met);
  const stars = leading === -1 ? goals.length : leading;
  return { goals, stars: stars as 0 | 1 | 2 | 3 };
};
