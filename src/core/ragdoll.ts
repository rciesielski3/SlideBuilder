import { Box, Chain, Circle, Edge, RevoluteJoint, World, type Body } from 'planck';
import { DEFAULT_RIDE, type RideResult } from './ride';
import type { Point, TrackNode } from './track';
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

// centres and joint anchors in the rider's own frame: x along the track, feet at y = 0
export const RIDER_CENTRES: Readonly<Record<RiderPart, Point>> = {
  torso: { x: 0, y: 0.62 },
  head: { x: 0, y: 0.93 },
  arm: { x: 0, y: 0.6 },
  leg: { x: 0, y: 0.21 },
};

export const RIDER_JOINTS: readonly { part: RiderPart; y: number; lower: number; upper: number }[] = [
  { part: 'head', y: 0.82, lower: -0.5, upper: 0.5 },
  { part: 'arm', y: 0.78, lower: -2.5, upper: 2.5 },
  { part: 'leg', y: 0.42, lower: -0.5, upper: 1.8 },
];

const RIDER_GROUP = -1;
const SPAWN_CLEARANCE = 0.05;
const GROUND_MARGIN = 1;
export const RIDER_HEIGHT = RIDER_CENTRES.head.y + HEAD_RADIUS;
const VELOCITY_ITERATIONS = 8;
const POSITION_ITERATIONS = 3;
export const STILL_SPEED = 0.01;
export const STILL_SPIN = 0.02;
export const REST_TIME = 0.5;
// joint friction: stops a loose limb from creeping for seconds after the fall
const JOINT_FRICTION_TORQUE = 0.005;

const moved = (from: RagdollPose, to: RagdollPose): boolean =>
  RIDER_PARTS.some(
    (part) =>
      Math.hypot(to[part].x - from[part].x, to[part].y - from[part].y) > STILL_SPEED * DEFAULT_RIDE.dt ||
      Math.abs(to[part].angle - from[part].angle) > STILL_SPIN * DEFAULT_RIDE.dt,
  );

const poseOf = (body: Body): Pose => {
  const { x, y } = body.getPosition();
  return { x, y, angle: body.getAngle() };
};

const perPart = <T>(make: (part: RiderPart) => T): Record<RiderPart, T> =>
  Object.fromEntries(RIDER_PARTS.map((part) => [part, make(part)])) as Record<RiderPart, T>;

const headingAt = (nodes: readonly TrackNode[], distance: number): number => {
  const node = nodes.find((n) => n.distance >= distance - 1e-9);
  if (!node) throw new Error('fly-off lies beyond the track');
  return node.heading;
};

export const groundYOf = (nodes: readonly TrackNode[]): number => Math.min(...nodes.map((n) => n.y)) - GROUND_MARGIN;

const riderToWorld = (origin: Point, heading: number, { x, y }: Point): Point => {
  const offset = rotate({ x, y: y + SPAWN_CLEARANCE }, heading);
  return { x: origin.x + offset.x, y: origin.y + offset.y };
};

export const standingPose = (origin: Point, heading: number): RagdollPose =>
  perPart((part) => ({ ...riderToWorld(origin, heading, RIDER_CENTRES[part]), angle: heading }));

export const simulateRagdoll = (
  nodes: readonly TrackNode[],
  ride: RideResult,
  maxTime: number = RAGDOLL_MAX_TIME,
): Ragdoll | undefined => {
  if (ride.outcome !== 'flew-off') return undefined;
  const origin = ride.samples.at(-1);
  if (!origin) throw new Error('ride has no samples');

  const { dt, gravity } = DEFAULT_RIDE;
  const heading = headingAt(nodes, ride.distance);
  const spawn = standingPose(origin, heading);

  const world = new World({ gravity: { x: 0, y: -gravity }, allowSleep: true });
  const groundY = groundYOf(nodes);
  // energy bound on the speed, so no rider can reach the end of the ground within the time cap
  const topSpeed = Math.sqrt(
    ride.exitVelocity.x ** 2 + ride.exitVelocity.y ** 2 + 2 * gravity * Math.max(0, origin.y + RIDER_HEIGHT - groundY),
  );
  const reach = topSpeed * maxTime + GROUND_MARGIN;
  const xs = nodes.map((n) => n.x);

  world.createBody().createFixture(new Chain(nodes.map(({ x, y }) => ({ x, y }))), { friction: 0.3 });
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

  for (const { part, y, lower, upper } of RIDER_JOINTS) {
    world.createJoint(
      new RevoluteJoint(
        {
          enableLimit: true,
          lowerAngle: lower,
          upperAngle: upper,
          enableMotor: true,
          motorSpeed: 0,
          maxMotorTorque: JOINT_FRICTION_TORQUE,
        },
        bodies.torso,
        bodies[part],
        riderToWorld(origin, heading, { x: 0, y }),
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
    world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    const frame = frameAt(step);
    if (moved(previous.pose, frame.pose)) crashEnd = frame.t;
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
