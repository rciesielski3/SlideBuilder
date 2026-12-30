import type { Point } from '../../core';

/** dp. `width` is the outlined rail and `core` its light middle; a sleeper has `sleeperInk` of outline round it. */
export const RAIL = { width: 10, core: 5.5, sleeperInk: 1.5 } as const;

// sizes at the zoom from which sleepers stop growing; further out they shrink, down to `smallest` of these
const SLEEPER = { fromScale: 44, smallest: 0.6, width: 6, length: 4.4, pitch: 20 } as const;
// a sleeper starts this far under the ride line, hidden by the rail
const SLEEPER_TOP = 8;
/** The least sky left between the outlines of two sleepers. */
export const SLEEPER_GAP = 2;
const WALK_STEP = 0.5;

export interface Sleeper {
  readonly from: Point;
  readonly to: Point;
  /** The unit way from `from` to `to`. */
  readonly out: Point;
}

const toSegment = (p: Point, { from, to }: Sleeper): number => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const k = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - from.x - k * dx, p.y - from.y - k * dy);
};

/** The distance between the middle lines of two sleepers that do not cross. */
export const sleeperDistance = (a: Sleeper, b: Sleeper): number =>
  Math.min(toSegment(a.from, b), toSegment(a.to, b), toSegment(b.from, a), toSegment(b.to, a));

/**
 * Sleepers under a track given in screen dp. They are spaced along the track, and further apart where a crest
 * brings their lower ends together, so that two of them never merge.
 */
export const sleepersOf = (
  points: readonly Point[],
  scale: number,
): { readonly width: number; readonly spots: readonly Sleeper[] } => {
  const q = Math.max(SLEEPER.smallest, Math.min(1, scale / SLEEPER.fromScale));
  const width = SLEEPER.width * q;
  const inked = width + RAIL.sleeperInk * 2;
  const bottom = RAIL.width + SLEEPER.length * q;
  const spots: Sleeper[] = [];
  const total = points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - (points[i]?.x ?? 0), p.y - (points[i]?.y ?? 0)), 0);
  let run = 0;
  let next = inked / 2;
  points.slice(1).forEach((b, i) => {
    const a = points[i] ?? b;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) return;
    const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    // under the track: to the right of the way it runs, on screen
    const out = { x: -along.y, y: along.x };
    for (; next <= run + length && next <= total - inked / 2; next += WALK_STEP) {
      const t = next - run;
      const under = (depth: number): Point => ({
        x: a.x + along.x * t + out.x * depth,
        y: a.y + along.y * t + out.y * depth,
      });
      const candidate = { from: under(SLEEPER_TOP), to: under(bottom), out };
      const last = spots.at(-1);
      if (last && sleeperDistance(last, candidate) < inked + SLEEPER_GAP) continue;
      spots.push(candidate);
      // the walk steps on once more after this
      next += SLEEPER.pitch * q - WALK_STEP;
    }
    run += length;
  });
  return { width, spots };
};
