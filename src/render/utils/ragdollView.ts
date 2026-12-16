import { RIDER_PARTS, rotate, type Point, type Pose, type Ragdoll } from '../../core';

export const boundsPoints = (track: readonly Point[], crash: Ragdoll | undefined): Point[] => {
  if (!crash) return [...track];
  const bodies = crash.frames.flatMap((frame) => RIDER_PARTS.map((part) => frame.pose[part]));
  const ground = track.slice(0, 1).map(({ x }) => ({ x, y: crash.groundY }));
  return [...track, ...bodies, ...ground];
};

export const boxCorners = ({ x, y, angle }: Pose, width: number, height: number): Point[] => {
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  return corners.map(([sx, sy]) => {
    const offset = rotate({ x: (sx * width) / 2, y: (sy * height) / 2 }, angle);
    return { x: x + offset.x, y: y + offset.y };
  });
};
