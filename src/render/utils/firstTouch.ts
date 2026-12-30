import {
  boxCorners,
  impactOf,
  lowestPoint,
  RIDER_PARTS,
  RIDER_SHAPES,
  type Point,
  type Ragdoll,
  type RagdollPose,
  type TrackNode,
} from '../../core';

const TOUCH_M = 0.05;
// the rider starts seated on the track, so a touch counts only after it has been clear of everything
const CLEAR_M = 0.15;

const surfaceAt = (nodes: readonly TrackNode[], x: number): number | undefined => {
  const next = nodes.findIndex((node) => node.x >= x);
  const a = nodes[next - 1];
  const b = nodes[next];
  if (!a || !b) return undefined;
  return b.x === a.x ? b.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
};

const pointsOf = (pose: RagdollPose): Point[] =>
  RIDER_PARTS.flatMap((part) => {
    const shape = RIDER_SHAPES[part];
    const body = pose[part];
    return shape.kind === 'circle'
      ? [{ x: body.x, y: body.y - shape.radius }]
      : boxCorners(body, shape.width, shape.height);
  });

const clearance = (pose: RagdollPose, nodes: readonly TrackNode[], groundY: number): number =>
  Math.min(
    lowestPoint(pose) - groundY,
    ...pointsOf(pose).map((point) => {
      const surface = surfaceAt(nodes, point.x);
      return surface === undefined ? Infinity : point.y - surface;
    }),
  );

/**
 * Seconds after the ride ended at which the fallen rider first touches the track below or the ground: a rider thrown
 * off the middle of the slide hits the slide long before the ground. Falls back to the ground impact.
 */
export const firstTouchOf = (crash: Ragdoll, nodes: readonly TrackNode[]): number | undefined => {
  let clear = false;
  for (const { t, pose } of crash.frames) {
    const gap = clearance(pose, nodes, crash.groundY);
    if (gap > CLEAR_M) clear = true;
    else if (clear && gap <= TOUCH_M) return t;
  }
  return impactOf(crash)?.t;
};
