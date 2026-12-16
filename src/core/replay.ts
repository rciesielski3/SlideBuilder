import type { Ragdoll, RagdollPose } from './ragdoll';
import { DEFAULT_RIDE, type RideResult } from './ride';
import type { Point } from './track';

export const SLOWMO_WINDOW = 1.2;
export const SLOWMO_SPEED = 0.4;

export type Playback =
  | { readonly phase: 'ride'; readonly rider: Point }
  | { readonly phase: 'crash' | 'slowmo'; readonly pose: RagdollPose }
  | { readonly phase: 'done'; readonly rider: Point; readonly pose?: RagdollPose };

const frameAt = <T extends { readonly t: number }>(frames: readonly T[], t: number): T => {
  const next = frames.findIndex((f) => f.t > t);
  const frame = next === -1 ? frames.at(-1) : frames[Math.max(0, next - 1)];
  if (!frame) throw new Error('no frames to play');
  return frame;
};

export const riderAt = (ride: RideResult, t: number, gravity: number = DEFAULT_RIDE.gravity): Point => {
  const last = ride.samples.at(-1);
  if (!last) throw new Error('ride has no samples');
  if (t < ride.time) return frameAt(ride.samples, t);
  if (ride.outcome !== 'flew-off') return last;
  const air = t - ride.time;
  return {
    x: last.x + ride.exitVelocity.x * air,
    y: last.y + ride.exitVelocity.y * air - 0.5 * gravity * air * air,
  };
};

export const playbackAt = (ride: RideResult, crash: Ragdoll | undefined, elapsed: number): Playback => {
  if (elapsed < ride.time) return { phase: 'ride', rider: riderAt(ride, elapsed) };
  if (!crash) return { phase: 'done', rider: riderAt(ride, elapsed) };

  const since = elapsed - ride.time;
  if (since < crash.crashEnd) return { phase: 'crash', pose: frameAt(crash.frames, since).pose };

  const slowFrom = Math.max(0, crash.crashEnd - SLOWMO_WINDOW);
  const slowAt = slowFrom + (since - crash.crashEnd) * SLOWMO_SPEED;
  if (slowAt < crash.crashEnd) return { phase: 'slowmo', pose: frameAt(crash.frames, slowAt).pose };

  return { phase: 'done', rider: riderAt(ride, ride.time), pose: frameAt(crash.frames, Infinity).pose };
};

export const elapsedAfterTap = (ride: RideResult, crash: Ragdoll | undefined, elapsed: number): number =>
  playbackAt(ride, crash, elapsed).phase === 'slowmo' ? Number.POSITIVE_INFINITY : 0;
