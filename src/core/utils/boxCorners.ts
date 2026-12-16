import type { Pose } from '../ragdoll';
import type { Point } from '../track';
import { rotate } from './rotate';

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
