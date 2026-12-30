import type { SoundEvent } from '../../content/sounds';
import { needsRagdoll, type Ragdoll, type RideResult, type RideSample, type TrackNode } from '../../core';
import { toKmh } from '../../core/utils/speed';
import { firstTouchOf } from './firstTouch';
import { gaugeShare } from './gauge';

export type OutcomeSound = Extract<SoundEvent, 'feet' | 'fall'>;

export interface RideCue {
  /** Seconds since the start of the ride. */
  readonly t: number;
  readonly event: Extract<SoundEvent, 'takeoff' | 'hopland'> | OutcomeSound;
}

/** 0 to 1 on the scale of the speedometer. */
export const speedLevel = ({ speed }: Pick<RideSample, 'speed'>): number => gaugeShare(toKmh(speed));

/** The sound that closes the ride; none for a ride that stalls or times out. */
export const outcomeSound = (ride: RideResult): OutcomeSound | undefined => {
  if (ride.dismount?.result === 'landed') return 'feet';
  return needsRagdoll(ride) ? 'fall' : undefined;
};

/**
 * Every hop leaves and lands the track once; the ride ends on its feet at the finish or falls at the first touch of
 * the track or the ground. A fall has no time until the ragdoll is known, so it is left out of the list until then.
 */
export const rideCues = (
  ride: RideResult,
  crash: Ragdoll | undefined,
  nodes: readonly TrackNode[],
): readonly RideCue[] => {
  const cues: RideCue[] = ride.hops.flatMap(({ takeoffT, landingT }) => [
    { t: takeoffT, event: 'takeoff' as const },
    { t: landingT, event: 'hopland' as const },
  ]);
  const closing = outcomeSound(ride);
  if (closing === 'feet') cues.push({ t: ride.time, event: 'feet' });
  else if (closing === 'fall' && crash) {
    cues.push({ t: ride.time + Math.min(firstTouchOf(crash, nodes) ?? crash.crashEnd, crash.crashEnd), event: 'fall' });
  }
  return cues;
};
