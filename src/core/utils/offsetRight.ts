import type { Point, TrackNode } from '../track';

export const offsetRight = (nodes: readonly TrackNode[], distance: number): Point[] =>
  nodes.map(({ x, y, heading }) => ({
    x: x + distance * Math.sin(heading),
    y: y - distance * Math.cos(heading),
  }));
