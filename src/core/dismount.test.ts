import { describe, expect, it } from 'vitest';
import { MAX_PIECES } from './draft';
import { simulateRagdoll, standingPose, RIDER_PARTS, RIDER_SHAPES } from './ragdoll';
import { playbackAt, riderAt } from './replay';
import {
  DEFAULT_RIDE,
  DISMOUNT_MAX_SPEED,
  DISMOUNT_MIN_ANGLE,
  type Dismount,
  needsRagdoll,
  simulateRide,
  type RideParams,
  type RideResult,
} from './ride';
import { DISMOUNT_BONUS, dismountBonus, scoreRide } from './score';
import { randomPieces } from './simReport';
import { buildTrack, groundYOf, TRACK_START, type PieceKind, type TrackNode } from './track';
import { boxCorners } from './utils/boxCorners';
import { createRng } from './utils/rng';

const lossless = { friction: 0, drag: 0 };
const nodesOf = (pieces: readonly PieceKind[], startHeadingDeg = TRACK_START.startHeadingDeg): TrackNode[] =>
  buildTrack({ start: TRACK_START.start, startHeadingDeg, pieces });
const rideOf = (pieces: readonly PieceKind[], params: Partial<RideParams> = {}, startHeadingDeg?: number): RideResult =>
  simulateRide(nodesOf(pieces, startHeadingDeg), { ...DEFAULT_RIDE, ...params });
const dropOf = (nodes: readonly TrackNode[]): number => {
  const first = nodes[0];
  if (!first) throw new Error('expected nodes');
  return first.y - groundYOf(nodes);
};
const dismountOf = (ride: RideResult): NonNullable<RideResult['dismount']> => {
  if (!ride.dismount) throw new Error('expected a dismount');
  return ride.dismount;
};

describe('dismount', () => {
  it('lands a rider leaving the track end at a moderate speed', () => {
    const ride = rideOf(['straight']);
    expect(ride.outcome).toBe('finished');
    const { result, impactSpeed, impactAngle } = dismountOf(ride);
    expect([result, impactSpeed <= DISMOUNT_MAX_SPEED, impactAngle >= DISMOUNT_MIN_ANGLE]).toEqual([
      'landed',
      true,
      true,
    ]);
  });

  it('makes a rider fall when the impact is faster than the limit', () => {
    const ride = rideOf(['straight'], { startSpeed: 20 });
    expect(ride.outcome).toBe('finished');
    const { result, impactSpeed } = dismountOf(ride);
    expect(result).toBe('fell');
    expect(impactSpeed).toBeGreaterThan(DISMOUNT_MAX_SPEED);
  });

  it('makes a rider fall on a shallow impact even when the speed is within the limit', () => {
    const ride = rideOf(['straight'], { ...lossless, startSpeed: 8.5 }, 0);
    const { result, impactSpeed, impactAngle } = dismountOf(ride);
    expect(impactSpeed).toBeLessThanOrEqual(DISMOUNT_MAX_SPEED);
    expect(impactAngle).toBeLessThan(DISMOUNT_MIN_ANGLE);
    expect(result).toBe('fell');
  });

  it('lands at exactly the minimum impact angle and falls just below it', () => {
    const fallSpeed = Math.sqrt(2 * DEFAULT_RIDE.gravity * dropOf(nodesOf(['straight'], 0)));
    const boundary = fallSpeed / Math.tan(DISMOUNT_MIN_ANGLE);
    const at = (startSpeed: number): Dismount => dismountOf(rideOf(['straight'], { ...lossless, startSpeed }, 0));
    expect(at(boundary)).toMatchObject({ result: 'landed' });
    expect(at(boundary * (1 - 1e-9))).toMatchObject({ result: 'landed' });
    expect(at(boundary * (1 + 1e-9))).toMatchObject({ result: 'fell' });
    expect(at(boundary).impactSpeed).toBeLessThan(DISMOUNT_MAX_SPEED);
  });

  it('lands up to the maximum impact speed and falls just above it', () => {
    const at = (startSpeed: number): Dismount => dismountOf(rideOf(['straight'], { ...lossless, startSpeed }));
    let [low, high] = [0, 20];
    for (let i = 0; i < 60; i++) {
      const mid = (low + high) / 2;
      if (at(mid).result === 'landed') low = mid;
      else high = mid;
    }
    const landed = at(low);
    const fell = at(high);
    expect(landed.impactSpeed).toBeLessThanOrEqual(DISMOUNT_MAX_SPEED);
    expect(landed.impactSpeed).toBeCloseTo(DISMOUNT_MAX_SPEED, 9);
    expect(fell.impactSpeed).toBeGreaterThan(DISMOUNT_MAX_SPEED);
    expect(fell.impactSpeed).toBeCloseTo(DISMOUNT_MAX_SPEED, 9);
    expect(fell.impactAngle).toBeGreaterThan(DISMOUNT_MIN_ANGLE);
  });

  it('lands a slow rider dropping steeply from the track end', () => {
    const { result, impactAngle } = dismountOf(rideOf(['straight'], { ...lossless, startSpeed: 1 }, 0));
    expect(result).toBe('landed');
    expect(impactAngle).toBeGreaterThan(Math.PI / 3);
  });

  it('drops a landed rider onto the ground below the track after the airtime of a free fall', () => {
    const nodes = nodesOf(['straight']);
    const ride = simulateRide(nodes);
    const end = nodes.at(-1);
    const last = ride.samples.at(-1);
    const { airtime } = dismountOf(ride);
    if (!end || !last) throw new Error('expected nodes and samples');
    expect(last.y).toBe(groundYOf(nodes));
    expect(last.x).toBeGreaterThan(end.x);
    const vy = ride.exitVelocity.y;
    expect(end.y + vy * airtime - 0.5 * DEFAULT_RIDE.gravity * airtime ** 2).toBeCloseTo(groundYOf(nodes), 9);
  });

  it('extends a landed ride through the flight to the landing time', () => {
    const ride = rideOf(['straight']);
    const takeoff = ride.samples.find((s) => s.x === nodesOf(['straight']).at(-1)?.x);
    const last = ride.samples.at(-1);
    if (!takeoff || !last) throw new Error('expected samples');
    expect(ride.samples.indexOf(takeoff)).toBeLessThan(ride.samples.length - 1);
    expect(last.t).toBeCloseTo(ride.time, 9);
    expect(ride.time).toBeCloseTo(takeoff.t + dismountOf(ride).airtime, 9);
  });

  it('keeps samples, time and exit velocity at the take-off when the rider falls', () => {
    const nodes = nodesOf(['straight']);
    const fell = simulateRide(nodes, { ...DEFAULT_RIDE, startSpeed: 20 });
    const end = nodes.at(-1);
    const last = fell.samples.at(-1);
    if (!end || !last) throw new Error('expected nodes and samples');
    expect(dismountOf(fell).result).toBe('fell');
    expect(last).toMatchObject({ x: end.x, y: end.y, t: fell.time });
    expect(fell.exitVelocity.x).toBeCloseTo(Math.cos(end.heading) * last.speed, 9);
    expect(fell.distance).toBe(end.distance);
  });

  it('keeps the distance and top speed whether the rider lands or falls', () => {
    const ride = rideOf(['straight', 'curve-down']);
    const fell = { ...ride, dismount: { ...dismountOf(ride), result: 'fell' as const } };
    expect(fell.distance).toBe(ride.distance);
    expect(fell.topSpeed).toBe(ride.topSpeed);
  });

  it('gives no dismount unless the ride finished', () => {
    const crashed = rideOf(['curve-down', 'curve-down', 'curve-down', 'curve-down']);
    expect(crashed.outcome).toBe('flew-off');
    expect(crashed.dismount).toBeUndefined();
  });

  it('is deterministic', () => {
    expect(rideOf(['straight', 'bump', 'straight'])).toEqual(rideOf(['straight', 'bump', 'straight']));
  });
});

describe('dismount direction', () => {
  it('never leaves a finished ride backwards on the steepest allowed tracks', () => {
    for (let length = 1; length <= MAX_PIECES; length++) {
      const ride = rideOf(Array<PieceKind>(length).fill('curve-up'));
      if (ride.outcome === 'finished') expect(ride.exitVelocity.x).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('needsRagdoll', () => {
  const finished = rideOf(['straight']);
  const withResult = (result: 'landed' | 'fell'): RideResult => ({
    ...finished,
    dismount: { ...dismountOf(finished), result },
  });

  it('is true for a fly-off and for a fall after finishing only', () => {
    expect(needsRagdoll({ ...finished, outcome: 'flew-off' })).toBe(true);
    expect(needsRagdoll(withResult('fell'))).toBe(true);
    expect(needsRagdoll(withResult('landed'))).toBe(false);
    expect(needsRagdoll({ ...finished, outcome: 'stalled', dismount: undefined })).toBe(false);
  });

  it('lets simulateRagdoll crash a fallen finisher from the take-off and nobody else', () => {
    const nodes = nodesOf(['straight']);
    const fell = simulateRide(nodes, { ...DEFAULT_RIDE, startSpeed: 20 });
    const crash = simulateRagdoll(nodes, fell);
    expect(crash?.frames.length).toBeGreaterThan(1);
    expect(simulateRagdoll(nodes, simulateRide(nodes))).toBeUndefined();
  });
});

describe('standingPose', () => {
  const origin = { x: 3, y: -2 };
  const pose = standingPose(origin);

  it('puts the feet on the origin', () => {
    const lowest = Math.min(
      ...RIDER_PARTS.map((part) => {
        const shape = RIDER_SHAPES[part];
        return shape.kind === 'circle'
          ? pose[part].y - shape.radius
          : Math.min(...boxCorners(pose[part], shape.width, shape.height).map(({ y }) => y));
      }),
    );
    expect(lowest).toBeCloseTo(origin.y, 9);
  });

  it('is upright with the head above the torso above the legs', () => {
    expect(RIDER_PARTS.map((part) => pose[part].angle)).toEqual([0, 0, 0, 0]);
    expect(pose.head.y).toBeGreaterThan(pose.torso.y);
    expect(pose.torso.y).toBeGreaterThan(pose.leg.y);
  });
});

describe('playback of a dismount', () => {
  it('shows a standing rider once a landed ride is done', () => {
    const ride = rideOf(['straight']);
    const last = ride.samples.at(-1);
    if (!last) throw new Error('expected samples');
    expect(playbackAt(ride, undefined, ride.time)).toEqual({
      phase: 'done',
      rider: riderAt(ride, ride.time),
      pose: standingPose(last),
    });
  });

  it('keeps flying the take-off arc after the take-off when the rider falls', () => {
    const ride = rideOf(['straight'], { startSpeed: 20 });
    const take = ride.samples.at(-1);
    if (!take) throw new Error('expected samples');
    const later = riderAt(ride, ride.time + 0.3);
    expect(later.x).toBeCloseTo(take.x + ride.exitVelocity.x * 0.3, 9);
    expect(later.y).toBeCloseTo(take.y + ride.exitVelocity.y * 0.3 - 0.5 * DEFAULT_RIDE.gravity * 0.09, 9);
  });
});

describe('scoring of a dismount', () => {
  const pieces: PieceKind[] = ['straight', 'curve-down', 'straight'];
  const ride = rideOf(pieces);
  const asFell = { ...ride, dismount: { ...dismountOf(ride), result: 'fell' as const } };
  const asLanded = { ...ride, dismount: { ...dismountOf(ride), result: 'landed' as const } };

  it('pays the flat bonus for a landing only', () => {
    expect(scoreRide(asLanded, pieces) - scoreRide(asFell, pieces)).toBe(DISMOUNT_BONUS);
    expect(dismountBonus(asLanded)).toBe(DISMOUNT_BONUS);
    expect(dismountBonus(asFell)).toBe(0);
    expect(dismountBonus({ ...asLanded, outcome: 'flew-off' })).toBe(0);
  });

  it('scores a fallen finish above the stalled ride on the same track', () => {
    const rng = createRng(7);
    const stalling = { ...DEFAULT_RIDE, friction: 0.6 };
    let compared = 0;
    for (let i = 0; i < 600; i++) {
      const track = randomPieces(rng);
      const finished = simulateRide(buildTrack({ ...TRACK_START, pieces: track }));
      const stalled = simulateRide(buildTrack({ ...TRACK_START, pieces: track }), stalling);
      if (finished.outcome !== 'finished' || stalled.outcome !== 'stalled') continue;
      const fell = { ...finished, dismount: { ...dismountOf(finished), result: 'fell' as const } };
      expect(scoreRide(fell, track)).toBeGreaterThanOrEqual(scoreRide(stalled, track));
      compared++;
    }
    expect(compared).toBeGreaterThan(10);
  });

  it('scores a fallen finish above a stalled ride of the same distance and top speed', () => {
    const stalled: RideResult = { ...asFell, outcome: 'stalled', dismount: undefined };
    expect(scoreRide(asFell, pieces)).toBeGreaterThan(scoreRide(stalled, pieces));
  });
});
