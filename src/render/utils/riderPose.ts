import {
  needsRagdoll,
  type Playback,
  type Point,
  type Pose,
  type Ragdoll,
  type RagdollPose,
  type RideResult,
  type RideSample,
  type RiderPosition,
} from '../../core';

export const DRAW_ORDER = ['arm2', 'leg', 'torso', 'arm', 'head'] as const;
export type PartName = (typeof DRAW_ORDER)[number];
export type Parts = Readonly<Record<PartName, Pose>>;

export type Figure =
  { readonly kind: 'seated' | 'ragdoll'; readonly parts: Parts } | { readonly kind: 'standing'; readonly at: Point };

/** Angles of the torso from vertical (+ leans back) and of the arms from straight down (+ forward). */
export interface Springs {
  readonly torso: number;
  readonly arm: number;
  readonly arm2: number;
}

export type Motion = (t: number) => Springs;

export const DECK_SPRINGS: Springs = { torso: -0.02, arm: 0.7, arm2: 1.15 };
const SPRING_STEP = 1 / 120;
// springs keep moving past the end while the ragdoll is not ready; a longer wait holds the last pose
const HOLD_TAIL = 3;

const RIDER_SCALE = 1.6;
const MIN_RIDER_RADIUS_DP = 42;
// the near wall covers this much of the seat
const SEAT_SINK_DP = 3;

const BLEND_RATE = 9;
const ARM_HALF = 0.17;
const SECOND_ARM_BEND = 0.6;
const HEAD_RADIUS = 0.185;
// the helmet and its outline reach this far above the head's centre
const HELMET_TOP = 0.197;
const HALF_SIZE: Readonly<Record<Exclude<PartName, 'head'>, { length: number; width: number }>> = {
  torso: { length: 0.21, width: 0.125 },
  arm: { length: 0.18, width: 0.055 },
  arm2: { length: 0.18, width: 0.055 },
  leg: { length: 0.22, width: 0.075 },
};

/** dp per metre the rider is drawn at: bigger than the world, so that it reads on a phone. */
export const riderRadius = (scale: number): number => Math.max(scale * RIDER_SCALE, MIN_RIDER_RADIUS_DP);

const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export const airAt = (ride: RideResult, t: number): boolean =>
  ride.hops.some(({ takeoffT, landingT }) => t >= takeoffT && t < landingT) ||
  (ride.dismount?.result === 'landed' && t >= ride.time - ride.dismount.airtime) ||
  (needsRagdoll(ride) && t >= ride.time);

const sampleAt = (samples: readonly RideSample[], t: number): { speed: number; heading: number } => {
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((samples[mid]?.t ?? 0) <= t) lo = mid;
    else hi = mid - 1;
  }
  const from = samples[lo];
  if (!from) throw new Error('ride has no samples');
  const to = samples[lo + 1] ?? from;
  const k = to.t > from.t ? Math.min(1, Math.max(0, (t - from.t) / (to.t - from.t))) : 0;
  return {
    speed: from.speed + (to.speed - from.speed) * k,
    heading: from.heading + wrapAngle(to.heading - from.heading) * k,
  };
};

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Integrates the springs once for the whole ride; the returned function only reads the result. */
export const rideMotion = (ride: RideResult): Motion => {
  const d = SPRING_STEP;
  const frames: Springs[] = [DECK_SPRINGS];
  let { torso, arm, arm2 } = DECK_SPRINGS;
  let vTorso = 0;
  let vArm = 0;
  let vArm2 = 0;
  let wasAir = false;
  const steps = Math.ceil((ride.time + HOLD_TAIL) / d);
  for (let i = 1; i <= steps; i++) {
    const T = i * d;
    const t = Math.min(T, ride.time);
    const air = airAt(ride, T);
    const { speed } = sampleAt(ride.samples, t);
    const turn =
      wrapAngle(
        sampleAt(ride.samples, Math.min(ride.time, t + 0.05)).heading -
          sampleAt(ride.samples, Math.max(0, t - 0.05)).heading,
      ) / 0.1;
    let torsoGoal = 0.04 + 0.34 * Math.min(1, speed / 9) + Math.max(-0.24, Math.min(0.24, -turn * 0.11));
    let armGoal = 0.9;
    if (air) {
      torsoGoal = -0.04;
      armGoal = 2.05 + 0.22 * Math.sin(T * 17);
    } else {
      armGoal += (torsoGoal - torso) * 2.2;
    }
    if (wasAir && !air) {
      vTorso -= 3.6;
      vArm -= 6;
    }
    wasAir = air;
    vTorso += ((torsoGoal - torso) * 85 - vTorso * 8.5) * d;
    torso += vTorso * d;
    vArm += ((armGoal - arm) * 150 - vArm * 14) * d;
    arm += vArm * d;
    const arm2Goal = air ? -2.1 - 0.22 * Math.sin(T * 17 + 1) : arm + 0.45;
    vArm2 += ((arm2Goal - arm2) * 150 - vArm2 * 15) * d;
    arm2 += vArm2 * d;
    frames.push({ torso, arm, arm2 });
  }

  return (t) => {
    const at = Math.min(frames.length - 1, Math.max(0, t / d));
    const from = frames[Math.floor(at)] ?? DECK_SPRINGS;
    const to = frames[Math.ceil(at)] ?? from;
    const k = at - Math.floor(at);
    return {
      torso: lerp(from.torso, to.torso, k),
      arm: lerp(from.arm, to.arm, k),
      arm2: lerp(from.arm2, to.arm2, k),
    };
  };
};

export const seatedParts = (at: RiderPosition, springs: Springs, scale: number): Parts => {
  const f = riderRadius(scale) / scale;
  const h = at.heading;
  const up = (from: Point, angle: number, length: number): Point => ({
    x: from.x - Math.sin(angle) * length * f,
    y: from.y + Math.cos(angle) * length * f,
  });
  const hip = up({ x: at.x, y: at.y - SEAT_SINK_DP / scale }, h, 0.075);
  const shoulder = up(hip, springs.torso, 0.34);
  const hand = (angle: number): Pose => ({
    x: shoulder.x + Math.sin(angle) * ARM_HALF * f,
    y: shoulder.y - Math.cos(angle) * ARM_HALF * f,
    angle,
  });
  const legAngle = h + 0.08;
  return {
    arm2: hand(springs.arm2),
    leg: {
      x: hip.x + Math.cos(legAngle) * 0.21 * f,
      y: hip.y + Math.sin(legAngle) * 0.21 * f,
      angle: legAngle + Math.PI / 2,
    },
    torso: { ...up(hip, springs.torso, 0.2), angle: springs.torso },
    arm: hand(springs.arm),
    head: { ...up(hip, springs.torso, 0.53), angle: 0 },
  };
};

const mapParts = (make: (name: PartName) => Pose): Parts =>
  Object.fromEntries(DRAW_ORDER.map((name) => [name, make(name)])) as Record<PartName, Pose>;

// the simulated bodies are physics-sized, so the drawn ones are spread around the torso to fit the bigger art
const spread = (pose: RagdollPose, headAtStart: number, f: number): Parts => {
  const out = ({ x, y, angle }: Pose): Pose => ({
    x: pose.torso.x + (x - pose.torso.x) * f,
    y: pose.torso.y + (y - pose.torso.y) * f,
    angle,
  });
  const arm = out(pose.arm);
  const half = ARM_HALF * f;
  const shoulder = { x: arm.x - Math.sin(arm.angle) * half, y: arm.y + Math.cos(arm.angle) * half };
  const bent = arm.angle + SECOND_ARM_BEND;
  const head = out(pose.head);
  return {
    arm2: { x: shoulder.x + Math.sin(bent) * half, y: shoulder.y - Math.cos(bent) * half, angle: bent },
    leg: out(pose.leg),
    torso: out(pose.torso),
    arm,
    head: { ...head, angle: head.angle - headAtStart },
  };
};

const bottomOf = (name: PartName, { y, angle }: Pose, f: number): number => {
  if (name === 'head') return y - HEAD_RADIUS * f;
  const { length, width } = HALF_SIZE[name];
  return y - (length * Math.abs(Math.cos(angle)) + width * Math.abs(Math.sin(angle))) * f;
};

/** `from` is the last drawn pose; the difference to the first crash frame dies out over about 0.25 s. */
export const ragdollParts = (
  crash: Pick<Ragdoll, 'frames' | 'groundY'>,
  pose: RagdollPose,
  t: number,
  from: Parts,
  scale: number,
): Parts => {
  const start = crash.frames[0];
  if (!start) throw new Error('no frames to play');
  const f = riderRadius(scale) / scale;
  const drawn = spread(pose, start.pose.head.angle, f);
  const first = spread(start.pose, start.pose.head.angle, f);
  const decay = Math.exp(-t * BLEND_RATE);
  const blended = mapParts((name) => ({
    x: drawn[name].x + (from[name].x - first[name].x) * decay,
    y: drawn[name].y + (from[name].y - first[name].y) * decay,
    angle: drawn[name].angle + wrapAngle(from[name].angle - first[name].angle) * decay,
  }));
  const lift = Math.max(0, crash.groundY - Math.min(...DRAW_ORDER.map((name) => bottomOf(name, blended[name], f))));
  return lift === 0 ? blended : mapParts((name) => ({ ...blended[name], y: blended[name].y + lift }));
};

/** dp from the track start up to the top of the helmet of the rider on the deck. */
export const deckHeadroom = (start: RiderPosition, scale: number): number => {
  const { head } = seatedParts(start, DECK_SPRINGS, scale);
  return (head.y - start.y) * scale + HELMET_TOP * riderRadius(scale);
};

export const deckFigure = (start: RiderPosition, scale: number): Figure => ({
  kind: 'seated',
  parts: seatedParts(start, DECK_SPRINGS, scale),
});

export interface RideFigure {
  readonly ride: RideResult;
  readonly crash: Ragdoll | undefined;
  readonly motion: Motion;
}

/** `held` is how long the screen has been waiting for the ragdoll at the end of the ride. */
export const figureAt = (
  { ride, crash, motion }: RideFigure,
  playback: Playback,
  elapsed: number,
  held: number,
  scale: number,
): Figure => {
  if (playback.phase === 'ride') {
    return { kind: 'seated', parts: seatedParts(playback.rider, motion(elapsed), scale) };
  }
  const end = motion(ride.time + held);
  if (crash && 'pose' in playback && playback.pose) {
    const last = ride.samples.at(-1);
    if (!last) throw new Error('ride has no samples');
    const { pose } = playback;
    const t = crash.frames.find((frame) => frame.pose === pose)?.t ?? Number.POSITIVE_INFINITY;
    return { kind: 'ragdoll', parts: ragdollParts(crash, pose, t, seatedParts(last, end, scale), scale) };
  }
  if (!('rider' in playback)) throw new Error('crash pose without a crash');
  if (ride.dismount?.result === 'landed') return { kind: 'standing', at: playback.rider };
  return { kind: 'seated', parts: seatedParts(playback.rider, end, scale) };
};
