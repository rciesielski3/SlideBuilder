import {
  hopBonus,
  RIDER_PARTS,
  RIDER_SHAPES,
  riderAt,
  type Hop,
  type PartShape,
  type Point,
  type Pose,
  type Ragdoll,
  type RagdollPose,
  type RideResult,
} from '../../core';

export const HOP_CUE_MIN_BONUS = 20;

export const CUE_RISE_PX_PER_S = 26;
const CUE_FADE_S = 0.25;
const POP_IN_S = 0.12;
const POP_SETTLE_S = 0.22;

export const HOP_CUE = { life: 0.9, minSize: 30, maxSize: 58, fullBonus: 150, goldBonus: 100 } as const;
export const LANDED_CUE = { life: 2.4, size: 58 } as const;
export const FALL_CUE = { life: 1.5, size: 54 } as const;
export const IMPACT_CUE = { life: 0.55, size: 34 } as const;

// the burst behind the impact word: 20 points alternating outer and inner radius, stretched wider than tall
export const BURST = { points: 20, reach: 1.8, inner: 0.55, stretch: 1.35, line: 5 } as const;

const GROUND_TOUCH_M = 0.03;

const bottomOf = ({ y, angle }: Pose, shape: PartShape): number =>
  shape.kind === 'circle'
    ? y - shape.radius
    : y - (shape.height / 2) * Math.abs(Math.cos(angle)) - (shape.width / 2) * Math.abs(Math.sin(angle));

export const lowestPoint = (pose: RagdollPose): number =>
  Math.min(...RIDER_PARTS.map((part) => bottomOf(pose[part], RIDER_SHAPES[part])));

export interface Impact {
  /** Seconds after the ride ended. */
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

/** The first moment any part of the fallen rider touches the ground, undefined if it never does. */
export const impactOf = ({ frames, groundY }: Ragdoll): Impact | undefined => {
  const frame = frames.find(({ pose }) => lowestPoint(pose) <= groundY + GROUND_TOUCH_M);
  return frame && { t: frame.t, x: frame.pose.torso.x, y: groundY };
};

/** Bigger hops get bigger words: linear from HOP_CUE.minSize at the cue threshold to maxSize at fullBonus. */
export const hopCueSize = (bonus: number): number => {
  const share = (bonus - HOP_CUE_MIN_BONUS) / (HOP_CUE.fullBonus - HOP_CUE_MIN_BONUS);
  return Math.round(HOP_CUE.minSize + (HOP_CUE.maxSize - HOP_CUE.minSize) * Math.min(1, Math.max(0, share)));
};

export const hopCueGold = (bonus: number): boolean => bonus >= HOP_CUE.goldBonus;

export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Centre coordinate that keeps a span of `size` around it inside [min, max]; centred if it does not fit. */
export const clampCentre = (centre: number, size: number, min: number, max: number): number =>
  max - min <= size ? (min + max) / 2 : Math.min(max - size / 2, Math.max(min + size / 2, centre));

export const PUFF_LIFE = 0.45;
export const PUFF_CIRCLES = 6;

export const CONFETTI_COUNT = 46;
export const CONFETTI_LIFE = 1.7;
export const CONFETTI_LIFT_PX = 40;

export const TRAIL_STEP_S = 0.05;

/** The bonus shown in the "Hop!" cue, or undefined for a hop worth too little to name. */
export const hopCueBonus = (airtime: number, index: number): number | undefined => {
  const bonus = hopBonus(airtime, index);
  return bonus >= HOP_CUE_MIN_BONUS ? bonus : undefined;
};

export const rnd = (i: number): number => {
  const v = Math.sin(i * 127.1) * 43758.5;
  return v - Math.floor(v);
};

export const popScale = (age: number): number => {
  if (age < POP_IN_S) return 0.5 + (age / POP_IN_S) * 0.7;
  if (age < POP_SETTLE_S) return 1.2 - ((age - POP_IN_S) / (POP_SETTLE_S - POP_IN_S)) * 0.2;
  return 1;
};

export interface CueFrame {
  alpha: number;
  rise: number;
  scale: number;
}

/** Fills `out` and returns true while a cue born `age` seconds ago is on screen. */
export const cueAt = (age: number, life: number, reducedMotion: boolean, out: CueFrame): boolean => {
  if (age < 0 || age > life) return false;
  out.alpha = age > life - CUE_FADE_S ? (life - age) / CUE_FADE_S : 1;
  out.rise = age * CUE_RISE_PX_PER_S;
  out.scale = reducedMotion ? 1 : popScale(age);
  return true;
};

export interface Disc {
  x: number;
  y: number;
  radius: number;
}

/** Circle `i` of a dust puff `age` seconds old, in screen px around its landing point. */
export const puffAt = (i: number, age: number, out: Disc): boolean => {
  if (age < 0 || age > PUFF_LIFE) return false;
  const spread = age / PUFF_LIFE;
  const side = i - (PUFF_CIRCLES - 1) / 2;
  out.x = side * 13 * spread * 1.6;
  out.y = -5 - age * 36 - (i % 2) * 7;
  out.radius = (13 - Math.abs(side) * 2) * (1 - spread) + 1;
  return true;
};

export interface Piece {
  x: number;
  y: number;
  angle: number;
}

/** Piece `i` of the confetti `u` seconds after the landing, in screen px from the landing point. */
export const confettiAt = (i: number, u: number, out: Piece): boolean => {
  if (u < 0 || u >= CONFETTI_LIFE) return false;
  const heading = -Math.PI * (0.15 + 0.7 * rnd(i));
  const speed = 230 + 260 * rnd(i + 50);
  out.x = Math.cos(heading) * speed * u;
  out.y = -CONFETTI_LIFT_PX + Math.sin(heading) * speed * u + 330 * u * u;
  out.angle = ((u * 500 * rnd(i + 9) + i * 40) * Math.PI) / 180;
  return true;
};

export interface HopPath {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly landing: Point;
}

/** World points along a hop, one per TRAIL_STEP_S from take-off, and where it lands. */
export const hopPath = (ride: RideResult, hop: Hop): HopPath => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; hop.takeoffT + k * TRAIL_STEP_S <= hop.landingT; k++) {
    const { x, y } = riderAt(ride, hop.takeoffT + k * TRAIL_STEP_S);
    xs.push(x);
    ys.push(y);
  }
  const { x, y } = riderAt(ride, hop.landingT);
  return { xs, ys, landing: { x, y } };
};

/** How many trail dots of a hop are laid at `t`: none unless the hop is airborne. */
export const trailDots = (hop: Hop, t: number, total: number): number =>
  t < hop.takeoffT || t >= hop.landingT ? 0 : Math.min(total, Math.floor((t - hop.takeoffT) / TRAIL_STEP_S) + 1);
