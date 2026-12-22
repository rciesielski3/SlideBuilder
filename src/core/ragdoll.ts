import { Box, Chain, Circle, Edge, RevoluteJoint, World, type Body } from 'planck';
import { DEFAULT_RIDE, needsRagdoll, type RideParams, type RideResult } from './ride';
import { GROUND_MARGIN, groundYOf, type Point, type TrackNode } from './track';
import { boxCorners } from './utils/boxCorners';
import { offsetRight } from './utils/offsetRight';
import { rotate } from './utils/rotate';

// order matters: planck creates the bodies in it, so changing it changes the simulation; render draws in it too
export const RIDER_PARTS = ['torso', 'head', 'arm', 'leg'] as const;

export type RiderPart = (typeof RIDER_PARTS)[number];

export type PartShape =
  | { readonly kind: 'circle'; readonly radius: number }
  | { readonly kind: 'box'; readonly width: number; readonly height: number };

export interface Pose extends Point {
  readonly angle: number;
}

export type RagdollPose = Readonly<Record<RiderPart, Pose>>;

export interface RagdollFrame {
  readonly t: number;
  readonly pose: RagdollPose;
}

export interface Ragdoll {
  readonly frames: readonly RagdollFrame[];
  readonly end: 'rest' | 'cap';
  readonly groundY: number;
  readonly crashEnd: number;
}

const HEAD_RADIUS = 0.11;

export const RIDER_SHAPES: Readonly<Record<RiderPart, PartShape>> = {
  torso: { kind: 'box', width: 0.2, height: 0.4 },
  head: { kind: 'circle', radius: HEAD_RADIUS },
  arm: { kind: 'box', width: 0.08, height: 0.36 },
  leg: { kind: 'box', width: 0.1, height: 0.42 },
};

export const RAGDOLL_MAX_TIME = 10;

// angles are counter-clockwise from the upright body, so a positive torso angle leans back and a positive limb swings forward
const TORSO_LEAN = 0.75;
const ARM_SWING = 0.8;
// a little above level, so the feet clear the track where it curves up
const LEG_SWING = Math.PI / 2 + 0.08;
const HIP: Point = { x: 0, y: 0 };
const SHOULDER_HEIGHT = 0.36;
const NECK_HEIGHT = 0.4;

const along = (from: Point, angle: number, length: number): Point => {
  const offset = rotate({ x: 0, y: length }, angle);
  return { x: from.x + offset.x, y: from.y + offset.y };
};

const SHOULDER = along(HIP, TORSO_LEAN, SHOULDER_HEIGHT);
const NECK = along(HIP, TORSO_LEAN, NECK_HEIGHT);

const perPart = <T>(make: (part: RiderPart) => T): Record<RiderPart, T> =>
  Object.fromEntries(RIDER_PARTS.map((part) => [part, make(part)])) as Record<RiderPart, T>;

const SEAT_FROM_HIP: Readonly<Record<RiderPart, Pose>> = {
  torso: { ...along(HIP, TORSO_LEAN, 0.2), angle: TORSO_LEAN },
  head: { ...along(NECK, TORSO_LEAN, HEAD_RADIUS), angle: TORSO_LEAN },
  arm: { ...along(SHOULDER, ARM_SWING, -0.18), angle: ARM_SWING },
  leg: { ...along(HIP, LEG_SWING, -0.21), angle: LEG_SWING },
};

const bottomOf = (shape: PartShape, pose: Pose): number =>
  shape.kind === 'circle'
    ? pose.y - shape.radius
    : Math.min(...boxCorners(pose, shape.width, shape.height).map(({ y }) => y));

const SEAT_LIFT = -Math.min(...RIDER_PARTS.map((part) => bottomOf(RIDER_SHAPES[part], SEAT_FROM_HIP[part])));

const onSurface = <T extends Point>(point: T): T => ({ ...point, y: point.y + SEAT_LIFT });

// part centres and joint anchors in the rider's own frame: x along the track, the track surface at y = 0
export const RIDER_SEAT: Readonly<Record<RiderPart, Pose>> = perPart((part) => onSurface(SEAT_FROM_HIP[part]));

// limits are anatomical: how far the part may bend from a straight body, not from the seated pose
export const RIDER_JOINTS: readonly { part: RiderPart; anchor: Point; lower: number; upper: number }[] = [
  { part: 'head', anchor: onSurface(NECK), lower: -0.5, upper: 0.5 },
  { part: 'arm', anchor: onSurface(SHOULDER), lower: -2.5, upper: 2.5 },
  { part: 'leg', anchor: onSurface(HIP), lower: -0.5, upper: 1.8 },
];

const RIDER_GROUP = -1;
const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;
// at the ride's step hard impacts push joints far past their limits, and more solver iterations do not help
const SUBSTEPS = 4;
// planck's box and chain fixtures each have a 0.01 m skin, so a touching rider is kicked unless the chain sits that much lower
const CONTACT_SKIN = 0.02;
export const STILL_SPEED = 0.01;
export const STILL_SPIN = 0.02;
export const REST_TIME = 0.5;
// joint friction: stops a loose limb from creeping for seconds after the fall
const JOINT_FRICTION_TORQUE = 0.005;

const extentOf = (shape: PartShape): number =>
  shape.kind === 'circle' ? shape.radius : Math.hypot(shape.width, shape.height) / 2;

// farthest any part reaches from the point of contact, so it bounds the rider's height at every heading
export const RIDER_HEIGHT = Math.max(
  ...RIDER_PARTS.map((part) => Math.hypot(RIDER_SEAT[part].x, RIDER_SEAT[part].y) + extentOf(RIDER_SHAPES[part])),
);

const moved = (from: RagdollPose, to: RagdollPose, dt: number): boolean =>
  RIDER_PARTS.some(
    (part) =>
      Math.hypot(to[part].x - from[part].x, to[part].y - from[part].y) > STILL_SPEED * dt ||
      Math.abs(to[part].angle - from[part].angle) > STILL_SPIN * dt,
  );

const poseOf = (body: Body): Pose => {
  const { x, y } = body.getPosition();
  return { x, y, angle: body.getAngle() };
};

const headingAt = (nodes: readonly TrackNode[], distance: number): number => {
  const node = nodes.find((n) => n.distance >= distance - 1e-9);
  if (!node) throw new Error('fly-off lies beyond the track');
  return node.heading;
};

const riderToWorld = (origin: Point, heading: number, point: Point): Point => {
  const offset = rotate(point, heading);
  return { x: origin.x + offset.x, y: origin.y + offset.y };
};

export const seatedPose = (origin: Point, heading: number): RagdollPose =>
  perPart((part) => ({
    ...riderToWorld(origin, heading, RIDER_SEAT[part]),
    angle: heading + RIDER_SEAT[part].angle,
  }));

const sizeOf = (part: RiderPart): { width: number; height: number } => {
  const shape = RIDER_SHAPES[part];
  return shape.kind === 'box' ? shape : { width: 2 * shape.radius, height: 2 * shape.radius };
};

const HIP_HEIGHT = sizeOf('leg').height;
const RIDER_STAND: Readonly<Record<RiderPart, Point>> = {
  leg: { x: 0, y: HIP_HEIGHT / 2 },
  torso: { x: 0, y: HIP_HEIGHT + sizeOf('torso').height / 2 },
  head: { x: 0, y: HIP_HEIGHT + NECK_HEIGHT + HEAD_RADIUS },
  arm: {
    x: (sizeOf('torso').width + sizeOf('arm').width) / 2,
    y: HIP_HEIGHT + SHOULDER_HEIGHT - sizeOf('arm').height / 2,
  },
};

export const standingPose = (origin: Point): RagdollPose =>
  perPart((part) => ({ ...riderToWorld(origin, 0, RIDER_STAND[part]), angle: 0 }));

export const simulateRagdoll = (
  nodes: readonly TrackNode[],
  ride: RideResult,
  maxTime: number = RAGDOLL_MAX_TIME,
  params: Pick<RideParams, 'dt' | 'gravity'> = DEFAULT_RIDE,
): Ragdoll | undefined => {
  if (!needsRagdoll(ride)) return undefined;
  const origin = ride.samples.at(-1);
  if (!origin) throw new Error('ride has no samples');

  const { dt, gravity } = params;
  const heading = headingAt(nodes, ride.distance);
  const spawn = seatedPose(origin, heading);

  const world = new World({ gravity: { x: 0, y: -gravity }, allowSleep: true });
  const groundY = groundYOf(nodes);
  // energy bound on the speed, so no rider can reach the end of the ground within the time cap
  const topSpeed = Math.sqrt(
    ride.exitVelocity.x ** 2 + ride.exitVelocity.y ** 2 + 2 * gravity * Math.max(0, origin.y + RIDER_HEIGHT - groundY),
  );
  const reach = topSpeed * maxTime + GROUND_MARGIN;
  const xs = nodes.map((n) => n.x);

  world.createBody().createFixture(new Chain(offsetRight(nodes, CONTACT_SKIN)), { friction: 0.3 });
  world
    .createBody()
    .createFixture(new Edge({ x: Math.min(...xs) - reach, y: groundY }, { x: Math.max(...xs) + reach, y: groundY }), {
      friction: 0.6,
    });

  const createPart = (part: RiderPart): Body => {
    const body = world.createBody({
      type: 'dynamic',
      position: { x: spawn[part].x, y: spawn[part].y },
      angle: spawn[part].angle,
      linearVelocity: ride.exitVelocity,
    });
    const shape = RIDER_SHAPES[part];
    body.createFixture(
      shape.kind === 'circle' ? new Circle(shape.radius) : new Box(shape.width / 2, shape.height / 2),
      { density: 1, friction: 0.6, filterGroupIndex: RIDER_GROUP },
    );
    return body;
  };

  const bodies = perPart(createPart);

  for (const { part, anchor, lower, upper } of RIDER_JOINTS) {
    // planck measures a joint from the angle the bodies are spawned at
    const seatedBend = RIDER_SEAT[part].angle - RIDER_SEAT.torso.angle;
    world.createJoint(
      new RevoluteJoint(
        {
          enableLimit: true,
          lowerAngle: lower - seatedBend,
          upperAngle: upper - seatedBend,
          enableMotor: true,
          motorSpeed: 0,
          maxMotorTorque: JOINT_FRICTION_TORQUE,
        },
        bodies.torso,
        bodies[part],
        riderToWorld(origin, heading, anchor),
      ),
    );
  }

  const frameAt = (step: number): RagdollFrame => ({
    t: step * dt,
    pose: perPart((part) => poseOf(bodies[part])),
  });

  let previous = frameAt(0);
  const frames = [previous];
  let crashEnd = 0;
  let end: Ragdoll['end'] = 'cap';
  const maxSteps = Math.round(maxTime / dt);
  for (let step = 1; step <= maxSteps; step++) {
    for (let i = 0; i < SUBSTEPS; i++) world.step(dt / SUBSTEPS, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    const frame = frameAt(step);
    if (moved(previous.pose, frame.pose, dt)) crashEnd = frame.t;
    frames.push(frame);
    previous = frame;
    // planck sleeps bodies only once its position solve converges, which some motionless poses never do
    if (Object.values(bodies).every((body) => !body.isAwake()) || frame.t - crashEnd >= REST_TIME) {
      end = 'rest';
      break;
    }
  }
  return { frames, end, groundY, crashEnd };
};
