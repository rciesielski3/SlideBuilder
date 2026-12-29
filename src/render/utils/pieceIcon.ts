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
