import { RIDER_PARTS, RIDER_SHAPES, type PartShape, type Pose, type Ragdoll, type RagdollPose } from './ragdoll';

const GROUND_TOUCH_M = 0.03;

const bottomOf = ({ y, angle }: Pose, shape: PartShape): number =>
  shape.kind === 'circle'
    ? y - shape.radius
    : y - (shape.height / 2) * Math.abs(Math.cos(angle)) - (shape.width / 2) * Math.abs(Math.sin(angle));

export const lowestPoint = (pose: RagdollPose): number =>
  Math.min(...RIDER_PARTS.map((part) => bottomOf(pose[part], RIDER_SHAPES[part])));

export interface Impact {
  /** Seconds after the ride ended. */
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

/** The first moment any part of the fallen rider touches the ground, undefined if it never does. */
export const impactOf = ({ frames, groundY }: Ragdoll): Impact | undefined => {
  const frame = frames.find(({ pose }) => lowestPoint(pose) <= groundY + GROUND_TOUCH_M);
  return frame && { t: frame.t, x: frame.pose.torso.x, y: groundY };
};
