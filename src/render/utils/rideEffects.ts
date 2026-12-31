import { hopBonus, riderAt, type Hop, type Point, type RideResult, type RideSample } from '../../core';
import { GAUGE_WARN_KMH } from './gauge';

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

/** The share of its size a box tilted by `degrees` may keep so that its corners fit in `area`, and the room it then takes. */
export const tiltedFit = (
  width: number,
  height: number,
  degrees: number,
  area: Bounds,
): { share: number; width: number; height: number } => {
  const radians = (Math.abs(degrees) * Math.PI) / 180;
  const across = width * Math.cos(radians) + height * Math.sin(radians);
  const down = height * Math.cos(radians) + width * Math.sin(radians);
  const share = Math.max(0, Math.min(1, (area.right - area.left) / across, (area.bottom - area.top) / down));
  return { share, width: across * share, height: down * share };
};

/** Where a word goes: above the rider's head, or left or right of it. */
export type CueSide = -1 | 0 | 1;

const FACE_GAP = 6;

/** The area left to a word on one side of the face, inside `area` also when the face is not. */
export const besideFace = (side: -1 | 1, face: Bounds, area: Bounds): Bounds =>
  side < 0
    ? { ...area, right: Math.min(area.right, face.left - FACE_GAP) }
    : { ...area, left: Math.max(area.left, face.right + FACE_GAP) };

/** How long a word that is already up takes to get to its place beside the head. */
export const CUE_GLIDE_S = 0.15;

/** A word is never made smaller than this share of its size to fit beside the head. */
export const CUE_MIN_SHARE = 0.3;

/**
 * Decides for a word of `width` by `height` at rest, centred on `x`: above while it fits, grown by `pop`, between the
 * top of the area and the head, else on the side of the face that lets it stay bigger, away from the side `taken` by
 * another word. The room beside is judged at rest, as it is while the word stands there.
 */
export const cueSide = (
  width: number,
  height: number,
  degrees: number,
  x: number,
  headTop: number,
  face: Bounds,
  area: Bounds,
  taken: CueSide = 0,
  pop = 1,
): CueSide => {
  const peak = tiltedFit(width * pop, height * pop, degrees, area);
  const centre = clampCentre(x, peak.width, area.left, area.right);
  const clear =
    area.top + peak.height <= Math.min(face.top, headTop) - FACE_GAP ||
    centre + peak.width / 2 <= face.left ||
    centre - peak.width / 2 >= face.right;
  const shareOn = (side: -1 | 1): number => tiltedFit(width, height, degrees, besideFace(side, face, area)).share;
  const left = shareOn(-1);
  const right = shareOn(1);
  if (clear || Math.max(left, right) < CUE_MIN_SHARE) return 0;
  if (taken === 1 && left >= CUE_MIN_SHARE) return -1;
  if (taken === -1 && right >= CUE_MIN_SHARE) return 1;
  return right >= left ? 1 : -1;
};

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

export const PEAK_POP = 1.2;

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

// the gauge turns orange at this speed, so the streaks start where the dial warns
export const SPEED_LINES_MIN_SPEED = GAUGE_WARN_KMH / 3.6;
export const SPEED_LINES_FULL_SPEED = SPEED_LINES_MIN_SPEED + 4;
export const SPEED_LINE_COUNT = 4;
export const SPEED_LINE = { width: 4, minLength: 18, extraLength: 22 } as const;

const STREAK_SCROLL_DP_PER_S = 260;
const STREAK_SCROLL_RANGE_DP = 30;

export interface Streak {
  /** Screen px from the rider to the middle of the streak. */
  x: number;
  y: number;
  length: number;
  /** Screen angle of the direction of travel, radians, y down. */
  angle: number;
}

/** Streak `i` trailing a rider moving at `speed` along `heading`; false at or below the speed where streaks start. */
export const streakAt = (i: number, clock: number, speed: number, heading: number, out: Streak): boolean => {
  if (speed <= SPEED_LINES_MIN_SPEED) return false;
  const share = Math.min(1, (speed - SPEED_LINES_MIN_SPEED) / (SPEED_LINES_FULL_SPEED - SPEED_LINES_MIN_SPEED));
  const behind = 34 + i * 9 + ((clock * STREAK_SCROLL_DP_PER_S + i * 37) % STREAK_SCROLL_RANGE_DP);
  const aside = -14 - i * 13;
  const angle = -heading;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const length = SPEED_LINE.minLength + SPEED_LINE.extraLength * share;
  const reach = behind + length / 2;
  out.x = -ux * reach - uy * aside;
  out.y = -uy * reach + ux * aside;
  out.length = length;
  out.angle = angle;
  return true;
};

/** The sample in force at `t`: the last one at or before it, or the first. */
export const sampleAt = (samples: readonly RideSample[], t: number): RideSample | undefined => {
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((samples[mid]?.t ?? 0) <= t) low = mid;
    else high = mid - 1;
  }
  return samples[low];
};
