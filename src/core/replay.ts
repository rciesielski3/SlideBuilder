import { impactOf } from './impact';
import { standingPose, type Ragdoll, type RagdollPose } from './ragdoll';
import { DEFAULT_RIDE, needsRagdoll, type RideResult, type RideSample } from './ride';

export type RiderPosition = Pick<RideSample, 'x' | 'y' | 'heading'>;

export const SLOWMO_WINDOW = 1.2;
export const SLOWMO_SPEED = 0.4;
export const REPLAY_LEAD = 0.3;

export interface ReplayWindow {
  readonly from: number;
  readonly to: number;
}

const windows = new WeakMap<Ragdoll, ReplayWindow>();

/**
 * The slice of the fall the slow-motion replay plays, in ragdoll seconds: SLOWMO_WINDOW long, ending at
 * crashEnd, but moved earlier when needed to include the first touch of the ground (REPLAY_LEAD before it).
 * A fall that never touches the ground replays from its start.
 */
export const replayWindow = (crash: Ragdoll): ReplayWindow => {
  const known = windows.get(crash);
  if (known) return known;
  const impact = impactOf(crash);
  const from = impact ? Math.min(Math.max(0, crash.crashEnd - SLOWMO_WINDOW), Math.max(0, impact.t - REPLAY_LEAD)) : 0;
  const found = { from, to: Math.min(crash.crashEnd, from + SLOWMO_WINDOW) };
  windows.set(crash, found);
  return found;
};

/** Where the ragdoll is `since` seconds after the ride ended: the live fall, then the replay window, then nothing. */
export const ragdollTimeAt = (crash: Ragdoll, since: number): number | undefined => {
  if (since < crash.crashEnd) return since;
  const { from, to } = replayWindow(crash);
  const at = from + (since - crash.crashEnd) * SLOWMO_SPEED;
  return at < to ? at : undefined;
};

export type Playback =
  | { readonly phase: 'ride'; readonly rider: RideSample }
  | { readonly phase: 'crash' | 'slowmo'; readonly pose: RagdollPose }
  | { readonly phase: 'done'; readonly rider: RiderPosition; readonly pose?: RagdollPose };

const frameAt = <T extends { readonly t: number }>(frames: readonly T[], t: number): T => {
  const next = frames.findIndex((f) => f.t > t);
  const frame = next === -1 ? frames.at(-1) : frames[Math.max(0, next - 1)];
  if (!frame) throw new Error('no frames to play');
  return frame;
};

export const riderAt = (ride: RideResult, t: number, gravity: number = DEFAULT_RIDE.gravity): RiderPosition => {
  const last = ride.samples.at(-1);
  if (!last) throw new Error('ride has no samples');
  if (t < ride.time) return frameAt(ride.samples, t);
  if (!needsRagdoll(ride)) return last;
  const air = t - ride.time;
  return {
    x: last.x + ride.exitVelocity.x * air,
    y: last.y + ride.exitVelocity.y * air - 0.5 * gravity * air * air,
    heading: last.heading,
  };
};

export const playbackAt = (
  ride: RideResult,
  crash: Ragdoll | undefined,
  elapsed: number,
  gravity: number = DEFAULT_RIDE.gravity,
): Playback => {
  if (elapsed < ride.time) return { phase: 'ride', rider: frameAt(ride.samples, elapsed) };
  if (!crash) {
    const rider = riderAt(ride, elapsed, gravity);
    return ride.dismount?.result === 'landed'
      ? { phase: 'done', rider, pose: standingPose(rider) }
      : { phase: 'done', rider };
  }

  const since = elapsed - ride.time;
  if (since < crash.crashEnd) return { phase: 'crash', pose: frameAt(crash.frames, since).pose };

  const slowAt = ragdollTimeAt(crash, since);
  if (slowAt !== undefined) return { phase: 'slowmo', pose: frameAt(crash.frames, slowAt).pose };

  return { phase: 'done', rider: riderAt(ride, ride.time, gravity), pose: frameAt(crash.frames, Infinity).pose };
};
