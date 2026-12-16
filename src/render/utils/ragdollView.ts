import { RIDER_PARTS, type Point, type Ragdoll } from '../../core';

export const boundsPoints = (track: readonly Point[], crash: Ragdoll | undefined): Point[] => {
  if (!crash) return [...track];
  const bodies = crash.frames.flatMap((frame) => RIDER_PARTS.map((part) => frame.pose[part]));
  const ground = track.slice(0, 1).map(({ x }) => ({ x, y: crash.groundY }));
  return [...track, ...bodies, ...ground];
};
