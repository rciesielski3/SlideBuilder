import { buildTrack, type PieceKind, type Point } from '../../core';

// real turns are too shallow to tell the pieces apart at button size
const RISE_EXAGGERATION = 3;
const INSET = 0.1;

export const pieceIcon = (kind: PieceKind, size: number): Point[] => {
  const nodes = buildTrack({ start: { x: 0, y: 0 }, startHeadingDeg: 0, pieces: [kind] });
  const scale = (size * (1 - 2 * INSET)) / Math.max(...nodes.map((n) => n.x));
  const ys = nodes.map((n) => n.y);
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  return nodes.map(({ x, y }) => ({
    x: size * INSET + x * scale,
    y: size / 2 - (y - middle) * scale * RISE_EXAGGERATION,
  }));
};

/** A polyline moved sideways by `distance`; positive is to the right of the way it runs, on screen. */
export const offsetLine = (points: readonly Point[], distance: number): Point[] =>
  points.map((p, i) => {
    const from = points[i - 1] ?? p;
    const to = points[i + 1] ?? p;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: p.x - ((to.y - from.y) / length) * distance, y: p.y + ((to.x - from.x) / length) * distance };
  });

/** `pitch` apart, `width` wide and reaching `depth` down from the piece, with `ink` of outline round each. */
export interface Ties {
  readonly pitch: number;
  readonly width: number;
  readonly depth: number;
  readonly ink: number;
}

/**
 * The sleepers of a piece icon stand upright, evenly spaced across it, so that a bend cannot make them cross.
 * The piece must run rightwards.
 */
export const tiesOf = (
  points: readonly Point[],
  { pitch, width, depth, ink }: Ties,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[] => {
  const first = points[0]?.x ?? 0;
  const span = (points.at(-1)?.x ?? 0) - first - width - ink * 2;
  const count = Math.floor(span / pitch) + 1;
  const start = first + ink + (span - (count - 1) * pitch) / 2;
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const x = start + i * pitch;
    const centre = x + width / 2;
    const after = points.findIndex((p) => p.x >= centre);
    const b = points[after < 1 ? 1 : after];
    const a = points[(after < 1 ? 1 : after) - 1];
    const y = a && b ? a.y + ((b.y - a.y) * (centre - a.x)) / (b.x - a.x) : 0;
    return { x, y, width, height: depth };
  });
};
