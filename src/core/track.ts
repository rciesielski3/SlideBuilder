export type PieceKind = 'straight' | 'curve-down' | 'curve-up' | 'bump';

export interface Segment {
  readonly length: number;
  readonly turnRad: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface TrackNode extends Point {
  readonly heading: number;
  readonly distance: number;
}

export interface TrackSpec {
  readonly start: Point;
  readonly startHeadingDeg: number;
  readonly pieces: readonly PieceKind[];
}

export const TRACK_START: Pick<TrackSpec, 'start' | 'startHeadingDeg'> = {
  start: { x: 0, y: 10 },
  startHeadingDeg: -25,
};

const ARC_STEPS = 6;
export const CURVE_ANGLE_DEG = 12;
const BUMP_ANGLE_DEG = 20;
const deg = (d: number): number => (d * Math.PI) / 180;

const arc = (length: number, turnDeg: number): Segment[] =>
  Array.from({ length: ARC_STEPS }, () => ({
    length: length / ARC_STEPS,
    turnRad: deg(turnDeg) / ARC_STEPS,
  }));

export const PIECES: Readonly<Record<PieceKind, readonly Segment[]>> = {
  straight: [{ length: 2, turnRad: 0 }],
  'curve-down': arc(2, -CURVE_ANGLE_DEG),
  'curve-up': arc(2, CURVE_ANGLE_DEG),
  bump: [...arc(1, BUMP_ANGLE_DEG), ...arc(2, -2 * BUMP_ANGLE_DEG), ...arc(1, BUMP_ANGLE_DEG)],
};

export const buildTrack = (spec: TrackSpec): TrackNode[] => {
  let heading = deg(spec.startHeadingDeg);
  let { x, y } = spec.start;
  let distance = 0;
  const nodes: TrackNode[] = [{ x, y, heading, distance }];

  for (const kind of spec.pieces) {
    for (const seg of PIECES[kind]) {
      heading += seg.turnRad;
      x += Math.cos(heading) * seg.length;
      y += Math.sin(heading) * seg.length;
      distance += seg.length;
      nodes.push({ x, y, heading, distance });
    }
  }
  return nodes;
};

export const GROUND_MARGIN = 1;

export const groundYOf = (nodes: readonly TrackNode[]): number => Math.min(...nodes.map((n) => n.y)) - GROUND_MARGIN;
