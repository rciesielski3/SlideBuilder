import {
  needsRagdoll,
  type Playback,
  type Point,
  type Pose,
  riderAt,
  RIDER_JOINTS,
  RIDER_SEAT,
  type Ragdoll,
  type RagdollPose,
  RIDER_SHAPES,
  rotate,
  type RideResult,
  type RideSample,
  type RiderPosition,
} from '../../core';
import type { ViewTransform } from './view';

export const DRAW_ORDER = ['arm2', 'leg', 'torso', 'arm', 'head'] as const;
export type PartName = (typeof DRAW_ORDER)[number];
export type Parts = Readonly<Record<PartName, Pose>>;

/** What a rider getting to their feet in the air adds: the legs come apart and the head grows. */
export interface GettingUp {
  readonly farLeg: Pose;
  readonly headScale: number;
}

export type Figure =
  | { readonly kind: 'seated'; readonly parts: Parts; readonly landing?: GettingUp }
  | { readonly kind: 'ragdoll'; readonly parts: Parts }
  | { readonly kind: 'standing'; readonly at: Point };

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
// the pose is complete this long before touchdown, so that the last frame of the flight already shows it
const SETTLE_TIME = 1 / 60;
const ARM_HALF = 0.17;
// the last stretch of the flight in which the rider gets to their feet; the longer, the less any part moves against it
const RISE_TIME = 0.4;
// Soles that have met the ground early go on down by this share of the rider's fall, in flights shorter than this.
// With a share of 0.1 the near shoe of the shortest flights all but stops; flights of about 0.5 s need the sink too,
// and longer ones are left as they looked.
const HELD_SINK = 0.15;
const HELD_SINK_AIRTIME = 0.6;
const LEG_RAISE = 0.08;
const LEG_REACH = 0.21;
const TORSO_REACH = 0.2;
const SECOND_ARM_BEND = 0.6;
const HEAD_RADIUS = 0.185;
/** The head's art unit, in rider radii. */
export const HEAD_UNIT = HEAD_RADIUS / 100;
// the physics joint overshoots its limit on impacts
const NECK_LIMIT = (33 * Math.PI) / 180;
// frames on each side
const SMOOTHING = 3;
// from the torso, 0 along the body and half a turn over the head; further back the hand would show behind the body
const ARM_BACK_LIMIT = (18 * Math.PI) / 180;
// the ground may push an arm further behind the body than it swings by itself
const ARM_PUSH_LIMIT = (40 * Math.PI) / 180;
// more than any step, so that the planned side leaves the limit of the shoulder only when both do
const OUT_OF_REACH = 100;
// frames on each side of a crossing that cannot wait for the arm to be clear of the ground
const ARM_CROSSING = 2;
const NECK_HEIGHT = RIDER_SHAPES.torso.kind === 'box' ? RIDER_SHAPES.torso.height / 2 : 0;
const NECK_TO_HEAD = RIDER_SHAPES.head.kind === 'circle' ? RIDER_SHAPES.head.radius : 0;
// the helmet and its outline reach this far above the head's centre
export const HELMET_TOP = 0.197;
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

// where the standing art has things, in standing units from the middle between the feet, y up
const STANDING = {
  torsoHeight: 181,
  headHeight: 352,
  hand: { x: 137, y: 340 },
  // from the straight down of a hanging arm to the line from the standing shoulder to the hand
  armAngle: Math.PI - Math.atan2(81, 110),
  footX: 32,
  // puts the outline of the shoe on the ground
  legPivot: 94,
} as const;
/** From hanging down to where the arms of the standing rider point. */
export const RAISED_ARM_ANGLE = STANDING.armAngle;
const HAND_REACH = 56 * STANDING_UNIT;
const HAND_RADIUS = 24.5;
/** How much bigger the standing head is than the seated one. */
export const STANDING_HEAD_SCALE = (100 * STANDING_UNIT) / HEAD_RADIUS;
// the far leg's place beside the near one in the art of the two legs, y down
const FAR_LEG = { x: 20, y: -13 } as const;

/** A circle of a part's outline: centre from the pivot with y down, and radius, in the part's art units. */
export type Circle = readonly [x: number, y: number, r: number];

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

const NEAR_LEG_OUTLINE: readonly Circle[] = [...trouser(0, 0), ...shoeAt(0, 89)];

const ARM_OUTLINE: readonly Circle[] = [
  [0, -48, 29],
  [0, 34, 29],
  // round the thumb, on either side
  [0, 48, 29],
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
  leg: [...trouser(FAR_LEG.x, FAR_LEG.y), ...shoeAt(FAR_LEG.x, 89 + FAR_LEG.y), ...NEAR_LEG_OUTLINE],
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

const mix = (a: Point, b: Point, k: number): Point => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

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

export const seatedParts = (at: RiderPosition, springs: Springs, scale: number): Parts => {
  const f = riderRadius(scale) / scale;
  const h = at.heading;
  const up = (from: Point, angle: number, length: number): Point => ({
    x: from.x - Math.sin(angle) * length * f,
    y: from.y + Math.cos(angle) * length * f,
  });
  const hip = up({ x: at.x, y: at.y - SEAT_SINK_DP / scale }, h, 0.075);
  const shoulder = up(hip, springs.torso, 0.34);
  const legAngle = h + LEG_RAISE;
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
const spread = (pose: RagdollPose, f: number): Omit<Parts, 'arm' | 'arm2'> => {
  const out = ({ x, y, angle }: Pose): Pose => ({
    x: pose.torso.x + (x - pose.torso.x) * f,
    y: pose.torso.y + (y - pose.torso.y) * f,
    angle,
  });
  return { leg: out(pose.leg), torso: out(pose.torso), head: out(pose.head) };
};

const bottomOf = (name: PartName, { y, angle }: Pose, f: number): number => {
  if (name === 'head') return y - HEAD_RADIUS * f;
  const { left, top, right, bottom } = PART_BOUNDS[name];
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  // a corner (x, y down) of the turned box stands x * sin - y * cos above the pivot
  return y + (Math.min(left * sin, right * sin) + Math.min(-top * cos, -bottom * cos)) * STANDING_UNIT * f;
};

const circlesBottom = (circles: readonly Circle[], { y, angle }: Pose, f: number, unit = STANDING_UNIT): number => {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return y + Math.min(...circles.map(([dx, dy, r]) => dx * sin - dy * cos - r)) * unit * f;
};

const outlineBottomOf = (name: PartName, pose: Pose, f: number): number =>
  name === 'head' ? bottomOf(name, pose, f) : circlesBottom(PART_OUTLINES[name], pose, f);

// an arm in the ground turns away from it, so in a crash only these carry the body
const BODY: readonly PartName[] = ['leg', 'torso', 'head'];

const liftNeeded = (
  parts: Parts,
  groundY: number,
  f: number,
  bottom = bottomOf,
  names: readonly PartName[] = DRAW_ORDER,
): number => Math.max(0, groundY - Math.min(...names.map((name) => bottom(name, parts[name], f))));

const lifted = (parts: Parts, lift: number): Parts =>
  lift === 0 ? parts : mapParts((name) => ({ ...parts[name], y: parts[name].y + lift }));

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const clampNeck = (angle: number): number => clamp(angle, -NECK_LIMIT, NECK_LIMIT);

const neckBend = ({ head, torso }: RagdollPose): number => clampNeck(wrapAngle(head.angle - torso.angle));

/** The point `length` from `from` in the direction of a hanging limb turned by `angle`. */
const along = ({ x, y }: Point, angle: number, length: number): Point => ({
  x: x + Math.sin(angle) * length,
  y: y - Math.cos(angle) * length,
});

// narrower towards the ends, so the first frame stays exact
const smoothed = (values: readonly number[]): number[] =>
  values.map((_, i) => {
    const half = Math.min(SMOOTHING, i, values.length - 1 - i);
    let sum = 0;
    for (let j = -half; j <= half; j++) sum += (half + 1 - Math.abs(j)) * (values[i + j] ?? 0);
    return sum / (half + 1) ** 2;
  });

type Side = 1 | -1;

interface Arm {
  /** From the torso, inside the limits of the shoulder. */
  readonly bend: number;
  /**
   * The side of straight down, in the world, that the arm is turned to when it would be in the ground: -1 or 1, and
   * between them while it crosses.
   */
  readonly side: number;
}

type Arms = Readonly<Record<'arm' | 'arm2', Arm>>;

interface Smoothed {
  readonly neck: number;
  readonly arms: Arms;
}

// a bend in the range from straight behind the legs to straight behind the head
const wrapBend = (angle: number): number => wrapAngle(angle - Math.PI / 2) + Math.PI / 2;

const clampArm = (bend: number): number => clamp(bend, -ARM_BACK_LIMIT, Math.PI + ARM_BACK_LIMIT);

const reachable = (bend: number): boolean => {
  const wrapped = wrapBend(bend);
  return Math.max(-wrapped, wrapped - Math.PI) <= ARM_PUSH_LIMIT + 1e-9;
};

/** How far from straight down an arm has to stay when its shoulder is `height` rider radii above the ground. */
const leastFromDown = (height: number): number => {
  const highest = Math.min(
    ...ARM_OUTLINE.map(([, y, r]) => (height - r * STANDING_UNIT) / (ARM_HALF + y * STANDING_UNIT)),
  );
  return Math.acos(clamp(highest, -1, 1));
};

// what the ride left beyond a limit opens that limit, and dies out with the blend
const blendedBend = (bend: number, start: number, shown: number, decay: number): number => {
  const beyond = (shown - clampArm(shown)) * decay;
  return clamp(
    bend + (shown - start) * decay,
    -ARM_BACK_LIMIT + Math.min(0, beyond),
    Math.PI + ARM_BACK_LIMIT + Math.max(0, beyond),
  );
};

const isBlocked = (bend: number, torso: number, least: number): boolean => Math.abs(wrapAngle(torso + bend)) < least;

/**
 * Where an arm has to cross while it is in the ground or at its edge, it goes through the ground over a few frames
 * rather than jumping over it.
 */
const eased = (sides: readonly number[], blocked: readonly boolean[]): number[] => {
  const out = [...sides];
  sides.forEach((side, i) => {
    const before = sides[i - 1];
    if (before === undefined || before === side || !(blocked[i] || blocked[i - 1])) return;
    for (let j = -ARM_CROSSING; j < ARM_CROSSING; j++) {
      if (i + j < 0 || i + j >= out.length) continue;
      out[i + j] = lerp(before, side, (j + ARM_CROSSING + 0.5) / (2 * ARM_CROSSING));
    }
  });
  return out;
};

/**
 * The side each frame pushes its arm to, planned over the whole crash: an arm in the ground cannot get to the other
 * side through it, so it has to cross while it is still clear of it.
 */
const planSides = (bends: readonly number[], torsos: readonly number[], least: readonly number[]): Side[] => {
  const tracks = bends.map((bend, i) => {
    const down = -(torsos[i] ?? 0);
    const clear = !isBlocked(bend, torsos[i] ?? 0, least[i] ?? 0);
    return ([-1, 1] as const).map((side) => (clear ? bend : down + side * (least[i] ?? 0)));
  });
  let cost: number[] = [0, 0];
  const back = tracks.map((track, i) => {
    const before = tracks[i - 1];
    const step = track.map((bend, state) => {
      const via = cost.map(
        (total, from) => total + wrapAngle(bend - (before?.[from] ?? bend)) ** 2 + (from === state ? 0 : 1e-9),
      );
      const from = (via[0] ?? 0) <= (via[1] ?? 0) ? 0 : 1;
      return { from, total: (via[from] ?? 0) + (reachable(bend) ? 0 : OUT_OF_REACH) };
    });
    cost = step.map(({ total }) => total);
    return step.map(({ from }) => from);
  });
  let state = (cost[0] ?? 0) < (cost[1] ?? 0) ? 0 : 1;
  const sides: Side[] = [];
  for (let i = tracks.length - 1; i >= 0; i--) {
    sides[i] = state === 0 ? -1 : 1;
    state = back[i]?.[state] ?? state;
  }
  return sides;
};

// an arm at rest beside the body, for the index a type check cannot rule out
const AT_REST: Arm = { bend: 0, side: 1 };

type Crash = Pick<Ragdoll, 'frames' | 'groundY'>;

/** What a crash is drawn with, besides the frame: the plan of the arms has to see the rider where they are drawn. */
interface Drawing {
  /** The last pose drawn before the crash. */
  readonly from: Parts;
  /** Rider radii per metre of the world. */
  readonly f: number;
  /** The face and the hat, in head art units. */
  readonly headOutline: readonly Circle[];
}

const inTorso = (at: Point, torso: Pose): Point => rotate({ x: at.x - torso.x, y: at.y - torso.y }, -torso.angle);

// the joint of the simulation, which an impact pulls apart; the drawn arm stays on it
const SHOULDER_OFFSET = inTorso(
  RIDER_JOINTS.find(({ part }) => part === 'arm')?.anchor ?? RIDER_SEAT.torso,
  RIDER_SEAT.torso,
);

/** The pose of an arm hanging from `shoulder`: its pivot is half an arm along it. */
const armAt = (shoulder: Point, angle: number, f: number): Pose => ({
  ...along(shoulder, angle, ARM_HALF * f),
  angle,
});

/**
 * Turns an arm that would be in the ground to the nearest clear angle on `side`, or on the other one if the shoulder
 * does not go that far, without moving the shoulder.
 */
const clearOfGround = (arm: Pose, torso: Pose, side: number, groundY: number, f: number): Pose => {
  const shoulder = along(arm, arm.angle, -ARM_HALF * f);
  const least = leastFromDown((shoulder.y - groundY) / f);
  if (Math.abs(wrapAngle(arm.angle)) >= least) return arm;
  return armAt(shoulder, reachable(side * least - torso.angle) ? side * least : -side * least, f);
};

/** From the middle of the torso to the middle of the head, in the torso's own axes and in rider radii. */
const headFromTorso = (neck: number): Point => {
  const { x, y } = rotate({ x: 0, y: NECK_TO_HEAD }, neck);
  return { x, y: NECK_HEIGHT + y };
};

/** A crash frame as drawn, but for the angles of its arms. */
interface Resting {
  readonly leg: Pose;
  readonly torso: Pose;
  readonly head: Pose;
  readonly shoulders: Readonly<Record<'arm' | 'arm2', Point>>;
}

/**
 * The difference of `from` to the first crash frame, `start`, dies out over about 0.25 s; the body is lifted out of the
 * ground, and the shoulders with it.
 */
const restingAt = (
  start: RagdollPose,
  groundY: number,
  pose: RagdollPose,
  t: number,
  neck: number,
  { from, f, headOutline }: Drawing,
): Resting => {
  const drawn = spread(pose, f);
  const first = spread(start, f);
  const decay = Math.exp(-t * BLEND_RATE);
  const blend = (name: 'leg' | 'torso'): Pose => ({
    x: drawn[name].x + (from[name].x - first[name].x) * decay,
    y: drawn[name].y + (from[name].y - first[name].y) * decay,
    angle: drawn[name].angle + wrapAngle(from[name].angle - first[name].angle) * decay,
  });
  const torso = blend('torso');
  // blended in the torso's axes, or the neck and the arms would get shorter on the way
  const onTorso = (own: Point, shown: Point): Point => {
    const offset = rotate(mix(own, { x: shown.x / f, y: shown.y / f }, decay), torso.angle);
    return { x: torso.x + offset.x * f, y: torso.y + offset.y * f };
  };
  const shoulder = (shown: Pose): Point =>
    onTorso(SHOULDER_OFFSET, inTorso(along(shown, shown.angle, -ARM_HALF * f), from.torso));
  const shownNeck = wrapAngle(from.head.angle - from.torso.angle);
  const parts = {
    leg: blend('leg'),
    torso,
    head: {
      ...onTorso(headFromTorso(neck), inTorso(from.head, from.torso)),
      angle: torso.angle + clampNeck(neck + wrapAngle(shownNeck - neckBend(start)) * decay),
    },
  };

  const lifts = (of: Pick<Parts, 'leg' | 'torso' | 'head'>): { bare: number; dressed: number } => {
    const bare = liftNeeded(of as Parts, groundY, f, bottomOf, BODY);
    return { bare, dressed: Math.max(bare, groundY - circlesBottom(headOutline, of.head, f, HEAD_UNIT)) };
  };
  const { bare, dressed } = lifts(parts);
  // only what the last drawn pose lacks is eased in, as it stands on the bare head
  const last = lifts(from);
  const lift = Math.max(bare, dressed - (last.dressed - last.bare) * decay);
  const up = <T extends Point>(at: T): T => ({ ...at, y: at.y + lift });
  return {
    leg: up(parts.leg),
    torso: up(parts.torso),
    head: up(parts.head),
    shoulders: { arm: up(shoulder(from.arm)), arm2: up(shoulder(from.arm2)) },
  };
};

const planned = (
  { frames, groundY }: Crash,
  start: RagdollPose,
  drawing: Drawing,
): ReadonlyMap<RagdollPose, Smoothed> => {
  const { from, f } = drawing;
  const necks = smoothed(frames.map(({ pose }) => neckBend(pose)));
  const bodies = frames.map(({ pose, t }, i) => restingAt(start, groundY, pose, t, necks[i] ?? 0, drawing));
  const torsos = bodies.map(({ torso }) => torso.angle);
  let previous: number | undefined;
  // unwrapped from frame to frame: wrapped on its own, a frame could jump from one limit to the other
  const bends = frames.map(({ pose }) => {
    const raw = pose.arm.angle - pose.torso.angle;
    previous = previous === undefined ? wrapAngle(raw) : previous + wrapAngle(raw - previous);
    return previous;
  });
  const decays = frames.map(({ t }) => Math.exp(-t * BLEND_RATE));
  const armFrom = (name: 'arm' | 'arm2', extra: number): Arm[] => {
    const own = smoothed(bends.map((bend) => clampArm(bend + extra)));
    const shown = from[name].angle - from.torso.angle;
    const drawn = own.map((bend, i) => blendedBend(bend, own[0] ?? 0, shown, decays[i] ?? 0));
    const least = bodies.map(({ shoulders }) => leastFromDown((shoulders[name].y - groundY) / f));
    const blocked = drawn.map((bend, i) => isBlocked(bend, torsos[i] ?? 0, least[i] ?? 0));
    const best = planSides(drawn, torsos, least);
    // a clear arm is on the side it points to, whatever was planned
    const taken = drawn.map((bend, i) =>
      blocked[i] ? (best[i] ?? 1) : wrapAngle((torsos[i] ?? 0) + bend) < 0 ? -1 : 1,
    );
    const sides = eased(taken, blocked);
    return own.map((bend, i) => ({ bend, side: sides[i] ?? 1 }));
  };
  const arm = armFrom('arm', 0);
  const arm2 = armFrom('arm2', SECOND_ARM_BEND);
  return new Map(
    frames.map(({ pose }, i) => [
      pose,
      { neck: necks[i] ?? 0, arms: { arm: arm[i] ?? AT_REST, arm2: arm2[i] ?? AT_REST } },
    ]),
  );
};

interface Planned {
  readonly key: string;
  readonly byPose: ReadonlyMap<RagdollPose, Smoothed>;
}

// whole crash at once and not a running filter, as playback jumps back for the slow motion
const crashes = new WeakMap<Ragdoll['frames'], Planned>();

/** Undefined for a pose that is none of the crash's frames. */
const smoothedPose = (crash: Crash, start: RagdollPose, pose: RagdollPose, drawing: Drawing): Smoothed | undefined => {
  const { from, f, headOutline } = drawing;
  // Not the places of `from`: the seat sinks by a few dp, so they move with every zoom of the camera, too little to
  // plan the whole crash anew. Rounded, or the same angles reached by other sums would.
  const key = [f, ...DRAW_ORDER.map((name) => from[name].angle)]
    .map((value) => value.toFixed(6))
    .concat(headOutline.map((circle) => circle.join(',')))
    .join(' ');
  let known = crashes.get(crash.frames);
  if (known?.key !== key) {
    known = { key, byPose: planned(crash, start, drawing) };
    crashes.set(crash.frames, known);
  }
  return known.byPose.get(pose);
};

/** A pose outside the crash has no neighbours to be smoothed or planned with. */
const onItsOwn = ({ groundY }: Crash, start: RagdollPose, pose: RagdollPose, drawing: Drawing): Smoothed => {
  const alone = planned({ frames: [{ t: 0, pose }], groundY }, start, drawing).get(pose);
  if (!alone) throw new Error('no such pose');
  return alone;
};

/** `from` is the last drawn pose. `headOutline` is the face and the hat, in head art units. */
export const ragdollParts = (
  crash: Pick<Ragdoll, 'frames' | 'groundY'>,
  pose: RagdollPose,
  t: number,
  from: Parts,
  scale: number,
  headOutline: readonly Circle[] = [],
): Parts => {
  const start = crash.frames[0]?.pose;
  if (!start) throw new Error('no frames to play');
  const f = riderRadius(scale) / scale;
  const drawing = { from, f, headOutline };
  const { neck, arms } = smoothedPose(crash, start, pose, drawing) ?? onItsOwn(crash, start, pose, drawing);
  const { leg, torso, head, shoulders } = restingAt(start, crash.groundY, pose, t, neck, drawing);
  const startBend = wrapAngle(start.arm.angle - start.torso.angle);
  const arm = (name: 'arm' | 'arm2', extra: number): Pose => {
    const shown = from[name].angle - from.torso.angle;
    const bend = blendedBend(arms[name].bend, clampArm(startBend + extra), shown, Math.exp(-t * BLEND_RATE));
    const hanging = armAt(shoulders[name], torso.angle + bend, f);
    return clearOfGround(hanging, torso, arms[name].side, crash.groundY, f);
  };
  return { arm2: arm('arm2', SECOND_ARM_BEND), leg, torso, arm: arm('arm', 0), head };
};

/**
 * Whether the far arm is drawn mirrored: behind the body its thumb would otherwise point down. It changes over where
 * no arm reaches, or where the hand is behind the torso.
 */
export const farArmMirrored = ({ torso, arm2 }: Parts): boolean => {
  const middle = Math.PI / 6;
  return wrapAngle(arm2.angle - torso.angle - middle) + middle < 0;
};

/**
 * The screen box of what an effect word must not hide: the head up to the top of its hat, and both raised hands of a
 * standing rider. `headTop` is in rider radii.
 */
export const faceOn = (figure: Figure, view: ViewTransform, headTop: number): Bounds => {
  const radius = riderRadius(view.scale);
  if (figure.kind === 'standing') {
    const feet = view.toScreen(figure.at);
    const unit = STANDING_UNIT * radius;
    const head = feet.y - STANDING.headHeight * unit;
    const half = (STANDING.hand.x + HAND_RADIUS) * unit;
    return {
      left: feet.x - half,
      right: feet.x + half,
      top: Math.min(head - headTop * STANDING_HEAD_SCALE * radius, feet.y - (STANDING.hand.y + HAND_RADIUS) * unit),
      bottom: head + HELMET_TOP * STANDING_HEAD_SCALE * radius,
    };
  }
  const head = view.toScreen(figure.parts.head);
  const grown = (figure.kind === 'seated' ? (figure.landing?.headScale ?? 1) : 1) * radius;
  return {
    left: head.x - HELMET_TOP * grown,
    right: head.x + HELMET_TOP * grown,
    top: head.y - headTop * grown,
    bottom: head.y + HELMET_TOP * grown,
  };
};

/** dp from the track start up to the top of the helmet, or of a taller hat (`headTop`, in rider radii), of the rider on the deck. */
export const deckHeadroom = (start: RiderPosition, scale: number, headTop = HELMET_TOP): number => {
  const { head } = seatedParts(start, DECK_SPRINGS, scale);
  return (head.y - start.y) * scale + headTop * riderRadius(scale);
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
  readonly headOutline?: readonly Circle[];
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

const smooth = (k: number): number => k * k * (3 - 2 * k);

/**
 * The seated pose of a ride that ends on the feet. Late in the flight the joints move to where the standing art has
 * them, measured from the falling rider, so that the change of figure does not jump and the fall goes on.
 */
const landingFigure = (
  { ride, motion, groundY }: RideFigure,
  at: RiderPosition,
  elapsed: number,
  airtime: number,
  scale: number,
): Figure => {
  const f = riderRadius(scale) / scale;
  const u = STANDING_UNIT * f;
  // Progress is counted in height fallen, not in time: nothing then rises faster than the rider falls.
  const heightAt = (t: number): number => riderAt(ride, t).y;
  const start = ride.time - Math.min(RISE_TIME, airtime);
  const from = heightAt(start);
  const to = heightAt(ride.time - SETTLE_TIME);
  const fallen = (from - at.y) / (from - to);
  // a rider still on the way up has been this low before the window opens
  const k = elapsed < start ? 0 : Math.min(1, Math.max(0, fallen));
  const share = smooth(k);
  const springs = motion(elapsed);
  // The far arm has the furthest to go, from in front to behind, so it goes evenly through the whole flight.
  const takeoff = ride.time - airtime;
  const raising = Math.min(1, (elapsed - takeoff) / (airtime - SETTLE_TIME));
  const farAngle = raising < 0 ? springs.arm2 : lerp(motion(takeoff).arm2, -STANDING.armAngle, raising);
  const seated = seatedParts(at, { ...springs, arm2: farAngle }, scale);
  if (share === 0) {
    return { kind: 'seated', parts: lifted(seated, liftNeeded(seated, groundY, f, outlineBottomOf)) };
  }

  const standing = (x: number, y: number): Point => ({ x: at.x + x * u, y: at.y + y * u });
  const lean = lerp(springs.torso, 0, share);
  const hip = mix(
    along(seated.torso, springs.torso, TORSO_REACH * f),
    standing(0, STANDING.torsoHeight - TORSO_REACH / STANDING_UNIT),
    share,
  );
  const arm = (seatedArm: Pose, side: 1 | -1, angle: number): Pose => {
    const raised = side * STANDING.armAngle;
    const hand = standing(side * STANDING.hand.x, STANDING.hand.y);
    const shoulder = mix(
      along(seatedArm, seatedArm.angle, -ARM_HALF * f),
      along(hand, raised, -(HAND_REACH + ARM_HALF) * f),
      share,
    );
    return { ...along(shoulder, angle, ARM_HALF * f), angle };
  };

  // the legs turn before they slide up behind the body, or their tops would show behind the back
  const legAngle = lerp(at.heading + LEG_RAISE, -Math.PI / 2, smooth(Math.min(1, k * 1.25)));
  const rest = (STANDING.torsoHeight - STANDING.legPivot) * u - TORSO_REACH * f;
  const legReach = lerp(LEG_REACH * f, rest, share * share);
  const turned: Pose = {
    x: hip.x + Math.cos(legAngle) * legReach - STANDING.footX * u * share,
    y: 0,
    angle: legAngle + Math.PI / 2,
  };
  const apart = { x: lerp(FAR_LEG.x, 2 * STANDING.footX, share) * u, y: lerp(FAR_LEG.y, 0, share) * u };
  const sin = Math.sin(turned.angle);
  const cos = Math.cos(turned.angle);
  const rise = apart.x * sin - apart.y * cos;
  // The legs are placed by their soles, not from the hip: these go from where they were to the point under the falling
  // rider, so they reach the ground with it and never before. Not eased, so that on a steep fall they never move up.
  const seatedSoles = circlesBottom(PART_OUTLINES.leg, seated.leg, f);
  let soles = lerp(Math.max(groundY, seatedSoles), at.y, k);
  if (seatedSoles < groundY) {
    // On a low drop the legs meet the ground early, and the way from the ground to the rider would first lead up.
    // So from there the soles are held down, lifting no more than their last bit of clearance needs. A short flight would
    // show them standing still, so there they sink.
    const reach = at.y - seatedSoles;
    const met = Math.min(1, Math.max(0, (from - reach - groundY) / (from - to)));
    const held = reach * met - (airtime < HELD_SINK_AIRTIME ? HELD_SINK : 0) * (from - to) * Math.max(0, k - met);
    soles = Math.min(soles, groundY + Math.max(held, (to - groundY) * k));
  }
  const bottom = Math.min(
    circlesBottom(NEAR_LEG_OUTLINE, turned, f),
    circlesBottom(NEAR_LEG_OUTLINE, turned, f) + rise,
  );
  const leg: Pose = { ...turned, y: soles - bottom };
  const farLeg: Pose = { x: leg.x + apart.x * cos + apart.y * sin, y: leg.y + rise, angle: leg.angle };

  return {
    kind: 'seated',
    parts: {
      arm2: arm(seated.arm2, -1, farAngle),
      leg,
      torso: { ...along(hip, lean, -TORSO_REACH * f), angle: lean },
      arm: arm(seated.arm, 1, lerp(seated.arm.angle, STANDING.armAngle, share)),
      head: { ...mix(seated.head, standing(0, STANDING.headHeight), share), angle: 0 },
    },
    landing: {
      farLeg,
      headScale: lerp(1, STANDING_HEAD_SCALE, share),
    },
  };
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
    if (ride.dismount?.result === 'landed') {
      return landingFigure(input, playback.rider, elapsed, ride.dismount.airtime, scale);
    }
    return { kind: 'seated', parts: groundedParts(playback.rider, motion(elapsed), groundY, scale) };
  }
  const end = motion(ride.time + held);
  if (crash && 'pose' in playback && playback.pose) {
    const { pose } = playback;
    const t = crash.frames.find((frame) => frame.pose === pose)?.t ?? Number.POSITIVE_INFINITY;
    const from = groundedParts(lastSample(ride), end, groundY, scale);
    return { kind: 'ragdoll', parts: ragdollParts(crash, pose, t, from, scale, input.headOutline) };
  }
  if (!('rider' in playback)) throw new Error('crash pose without a crash');
  if (ride.dismount?.result === 'landed') return { kind: 'standing', at: playback.rider };
  return { kind: 'seated', parts: groundedParts(playback.rider, end, groundY, scale) };
};
