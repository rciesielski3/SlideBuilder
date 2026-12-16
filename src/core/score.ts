import type { RideResult } from './ride';

const POINTS_PER_METER = 10;
const POINTS_PER_TOP_SPEED = 5;
const FINISH_FACTOR = 1.25;
const FLY_OFF_FACTOR = 0.5;

export const scoreRide = (ride: RideResult): number => {
  const base = ride.distance * POINTS_PER_METER + ride.topSpeed * POINTS_PER_TOP_SPEED;
  switch (ride.outcome) {
    case 'finished':
      return Math.round(base * FINISH_FACTOR);
    case 'flew-off':
      return Math.round(base * FLY_OFF_FACTOR);
    case 'stalled':
    case 'timeout':
      return Math.round(base);
  }
};
