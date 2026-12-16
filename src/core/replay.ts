import { DEFAULT_RIDE, type RideResult } from './ride';
import type { Point } from './track';

export const riderAt = (ride: RideResult, t: number, gravity: number = DEFAULT_RIDE.gravity): Point => {
  const last = ride.samples.at(-1);
  if (!last) throw new Error('ride has no samples');
  if (t < ride.time) {
    const clamped = Math.max(0, t);
    const idx = ride.samples.findIndex((s) => s.t > clamped) - 1;
    return ride.samples[Math.max(0, idx)] ?? last;
  }
  if (ride.outcome !== 'flew-off') return last;
  const air = t - ride.time;
  return {
    x: last.x + ride.exitVelocity.x * air,
    y: last.y + ride.exitVelocity.y * air - 0.5 * gravity * air * air,
  };
};
