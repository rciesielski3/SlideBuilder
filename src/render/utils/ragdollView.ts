import { RIDER_SHAPES, type Point, type Pose, type Ragdoll, type RiderPart } from '../../core';

export const boundsPoints = (track: readonly Point[], crash: Ragdoll | undefined): Point[] => {
  if (!crash) return [...track];
  const parts = Object.keys(RIDER_SHAPES) as RiderPart[];
  const bodies = crash.frames.flatMap((frame) => parts.map((part) => frame.pose[part]));
  const ground = track.slice(0, 1).map(({ x }) => ({ x, y: crash.groundY }));
  return [...track, ...bodies, ...ground];
};

export const boxCorners = ({ x, y, angle }: Pose, width: number, height: number): Point[] => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  return corners.map(([sx, sy]) => {
    const dx = (sx * width) / 2;
    const dy = (sy * height) / 2;
    return { x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos };
  });
};
