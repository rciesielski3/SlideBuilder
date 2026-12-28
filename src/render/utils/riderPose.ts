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
const RISE_TIME = 0.25;
const LEG_RAISE = 0.08;
const LEG_REACH = 0.21;
const TORSO_REACH = 0.2;
const SECOND_ARM_BEND = 0.6;
const HEAD_RADIUS = 0.185;
// the helmet and its outline reach this far above the head's centre
const HELMET_TOP = 0.197;
/** The standing figure's art unit, in rider radii; the ride parts are drawn in it too. */
export const STANDING_UNIT = 0.15 / 64;

export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const ARM_BOUNDS: Bounds = { left: -29, top: -77, right: 29, bottom: 80.5 };

/** What each part paints around its pivot, outline included, in standing units with y down as in the art. */
export const PART_BOUNDS: Readonly<Record<Exclude<PartName, 'head'>, Bounds>> = {
  torso: { left: -64.5, top: -100.5, right: 64.5, bottom: 100.5 },
  arm: ARM_BOUNDS,
  arm2: ARM_BOUNDS,
  // the toes and the far leg reach further towards +x than anything does towards -x
  leg: { left: -37, top: -108, right: 67, bottom: 94 },
};

// the middle of the standing figure's body above its feet, in rider radii
const STANDING_TORSO_HEIGHT = 181 * STANDING_UNIT;

/** A circle of a part's outline: centre from the pivot with y down, and radius, in standing units. */
type Circle = readonly [x: number, y: number, r: number];

const trouser = (x: number, y: number): Circle[] => [
  [x, y - 62, 33],
  [x - 33, y + 66, 0],
  [x + 33, y + 66, 0],
];
const shoeAt = (x: number, sole: number): Circle[] =>
  [
    [-32, 0],
    [-32, -30],
    [0, -30],
    [10, -30],
    [42, -26],
    [42, 0],
  ].map(([dx = 0, dy = 0]) => [x + dx, sole + dy, 5] as const);

const ARM_OUTLINE: readonly Circle[] = [
  [0, -48, 29],
  [0, 34, 29],
  [0, 56, 24.5],
];

// tighter than PART_BOUNDS, so that a landing shoe touches the ground instead of hovering over it
const PART_OUTLINES: Readonly<Record<Exclude<PartName, 'head'>, readonly Circle[]>> = {
  torso: [
    [0, -36, 64.5],
    [0, 36, 64.5],
  ],
  arm: ARM_OUTLINE,
  arm2: ARM_OUTLINE,
  leg: [...trouser(20, -13), ...trouser(0, 0), ...shoeAt(20, 76), ...shoeAt(0, 89)],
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
    const arm2Goal = air ? -1.35 - 0.22 * Math.sin(T * 17 + 1) : arm + 0.45;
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

/** `legAngle` is the direction the legs point in; by default just above the slide. */
export const seatedParts = (
  at: RiderPosition,
  springs: Springs,
  scale: number,
  legAngle = at.heading + LEG_RAISE,
): Parts => {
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
  return {
    arm2: hand(springs.arm2),
    leg: {
      x: hip.x + Math.cos(legAngle) * LEG_REACH * f,
      y: hip.y + Math.sin(legAngle) * LEG_REACH * f,
      angle: legAngle + Math.PI / 2,
    },
    torso: { ...up(hip, springs.torso, TORSO_REACH), angle: springs.torso },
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
  const { left, top, right, bottom } = PART_BOUNDS[name];
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  // a corner (x, y down) of the turned box stands x * sin - y * cos above the pivot
  return y + (Math.min(left * sin, right * sin) + Math.min(-top * cos, -bottom * cos)) * STANDING_UNIT * f;
};

const outlineBottomOf = (name: PartName, pose: Pose, f: number): number => {
  if (name === 'head') return bottomOf(name, pose, f);
  const sin = Math.sin(pose.angle);
  const cos = Math.cos(pose.angle);
  return pose.y + Math.min(...PART_OUTLINES[name].map(([x, y, r]) => x * sin - y * cos - r)) * STANDING_UNIT * f;
};

const liftNeeded = (parts: Parts, groundY: number, f: number, bottom = bottomOf): number =>
  Math.max(0, groundY - Math.min(...DRAW_ORDER.map((name) => bottom(name, parts[name], f))));

const lifted = (parts: Parts, lift: number): Parts =>
  lift === 0 ? parts : mapParts((name) => ({ ...parts[name], y: parts[name].y + lift }));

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
  return lifted(blended, liftNeeded(blended, crash.groundY, f));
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
  readonly groundY: number;
}

const lastSample = ({ samples }: RideResult): RideSample => {
  const last = samples.at(-1);
  if (!last) throw new Error('ride has no samples');
  return last;
};

/** The seated pose, never under the ground. */
const groundedParts = (at: RiderPosition, springs: Springs, groundY: number, scale: number): Parts => {
  const parts = seatedParts(at, springs, scale);
  return lifted(parts, liftNeeded(parts, groundY, riderRadius(scale) / scale));
};

/** The leg direction at which the shoes of a rider with the torso at standing height just reach the ground. */
const touchdownLeg = (torso: number): number => {
  const hipHeight = STANDING_TORSO_HEIGHT - Math.cos(torso) * TORSO_REACH;
  let below = -Math.PI / 2;
  let above = 0;
  for (let i = 0; i < 24; i++) {
    const angle = (below + above) / 2;
    const leg = { x: 0, y: Math.sin(angle) * LEG_REACH, angle: angle + Math.PI / 2 };
    if (hipHeight + outlineBottomOf('leg', leg, 1) < 0) below = angle;
    else above = angle;
  }
  return above;
};

/**
 * The seated pose of a ride that ends on the feet. Just before touchdown the legs swing down and the rider moves towards
 * where the standing figure appears, so that the change of figure does not jump.
 */
const landingParts = (
  { ride, motion, groundY }: RideFigure,
  at: RiderPosition,
  elapsed: number,
  airtime: number,
  scale: number,
): Parts => {
  const f = riderRadius(scale) / scale;
  const window = Math.min(RISE_TIME, airtime);
  const k = Math.min(1, Math.max(0, (elapsed - (ride.time - window)) / window));
  const share = k * k * (3 - 2 * k);
  let legAngle = at.heading + LEG_RAISE;
  if (share > 0) legAngle += share * wrapAngle(touchdownLeg(motion(ride.time).torso) - legAngle);
  const parts = seatedParts(at, motion(elapsed), scale, legAngle);
  const across = share * (at.x - parts.torso.x);
  const towards = share * (groundY + STANDING_TORSO_HEIGHT * f - parts.torso.y);
  const rise = Math.max(towards, liftNeeded(parts, groundY, f, outlineBottomOf));
  return mapParts((name) => ({ ...parts[name], x: parts[name].x + across, y: parts[name].y + rise }));
};

/** `held` is how long the screen has been waiting for the ragdoll at the end of the ride. */
export const figureAt = (
  input: RideFigure,
  playback: Playback,
  elapsed: number,
  held: number,
  scale: number,
): Figure => {
  const { ride, crash, motion, groundY } = input;
  if (playback.phase === 'ride') {
    const parts =
      ride.dismount?.result === 'landed'
        ? landingParts(input, playback.rider, elapsed, ride.dismount.airtime, scale)
        : groundedParts(playback.rider, motion(elapsed), groundY, scale);
    return { kind: 'seated', parts };
  }
  const end = motion(ride.time + held);
  if (crash && 'pose' in playback && playback.pose) {
    const { pose } = playback;
    const t = crash.frames.find((frame) => frame.pose === pose)?.t ?? Number.POSITIVE_INFINITY;
    const from = groundedParts(lastSample(ride), end, groundY, scale);
    return { kind: 'ragdoll', parts: ragdollParts(crash, pose, t, from, scale) };
  }
  if (!('rider' in playback)) throw new Error('crash pose without a crash');
  if (ride.dismount?.result === 'landed') return { kind: 'standing', at: playback.rider };
  return { kind: 'seated', parts: groundedParts(playback.rider, end, groundY, scale) };
};
