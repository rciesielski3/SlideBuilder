import {
  riderAt,
  rotate,
  type Playback,
  type Point,
  type Pose,
  type RideResult,
  type RiderPosition,
  type TrackNode,
} from '../../core';
import {
  DECK_SPRINGS,
  deckFigure,
  figureAt,
  riderRadius,
  seatedParts,
  smooth,
  wrapAngle,
  type Figure,
  type Parts,
  type RideFigure,
  type Seat,
  type Springs,
} from './riderPose';

// all in rider radii
const SEAT_LIFT = 0.17;
const CLIMB_RISE = 0.3;
/** How high above the rail the rider is as the track ends. */
export const EXIT_LIFT = SEAT_LIFT + CLIMB_RISE;
// pulls the shoes back behind the front board; the legs stretch out again on the way out
const LEG_TUCK = 0.12;
/** The empty cart stops this far short of the end of the track, so that its lamp clears the buffer. */
export const CART_STOP = 0.75;
const RISE_FADE_S = 0.45;
// a slow exit comes down beside the end of the rail: they push off early to where they are clear of it
const CLEAR_AHEAD = 0.25;
const PUSH_OFF_S = 0.15;
// the pose must be the plain one before touchdown, as the landing is
const SETTLE_S = 1 / 60;
// the last moments of a hop, in which the cart turns to the slope it lands on
const LEVEL_S = 0.12;
// a rider thrown just past the stop has hardly begun to climb; the fall takes over from wherever they got to
const THROWN_CLIMB_S = 0.1;

// the cart with its boards and lamp, from the middle of its foot
const CART_BOX = { back: -0.45, front: 0.61, top: 0.47 };
// how far a part reaches from its middle
const REACH = { torso: 0.24, head: 0.2, leg: 0.27 } as const;

const share = (k: number): number => smooth(Math.min(1, Math.max(0, k)));

const mapParts = (parts: Parts, move: (pose: Pose) => Pose): Parts => ({
  arm2: move(parts.arm2),
  leg: move(parts.leg),
  torso: move(parts.torso),
  arm: move(parts.arm),
  head: move(parts.head),
});

/** The rider sitting in the cart at `at`, turned with it: everything they are made of, the legs drawn in. */
export const aboardParts: Seat = (at, springs, scale) => {
  const f = riderRadius(scale) / scale;
  const parts = seatedParts({ x: 0, y: 0, heading: 0 }, springs, scale);
  const tucked = { ...parts, leg: { ...parts.leg, x: parts.leg.x - LEG_TUCK * f } };
  return mapParts(tucked, ({ x, y, angle }) => {
    const turned = rotate({ x, y: y + SEAT_LIFT * f }, at.heading);
    return { x: at.x + turned.x, y: at.y + turned.y, angle: angle + at.heading };
  });
};

/**
 * The rider `out` of the way out of the cart: 0 is sitting in it, 1 is clear of it, sitting as on a slide and as high
 * as the end of the track wants them.
 */
const climbingParts = (at: RiderPosition, springs: Springs, scale: number, out: number): Parts => {
  const aboard = aboardParts(at, springs, scale);
  const k = smooth(out);
  if (k === 0) return aboard;
  const rise = ((SEAT_LIFT + CLIMB_RISE * Math.sin((out * Math.PI) / 2)) * riderRadius(scale)) / scale;
  const plain = seatedParts(at, springs, scale);
  const mix = (name: keyof Parts): Pose => {
    const [from, to] = [aboard[name], plain[name]];
    return {
      x: from.x + (to.x - from.x) * k,
      y: from.y + (to.y + rise - from.y) * k,
      angle: from.angle + wrapAngle(to.angle - from.angle) * k,
    };
  };
  return { arm2: mix('arm2'), leg: mix('leg'), torso: mix('torso'), arm: mix('arm'), head: mix('head') };
};

const poseOf = ({ x, y, heading }: RiderPosition): Pose => ({ x, y, angle: heading });

/** Whether any of the rider is still over the cart, and so behind its front; `f` is the rider radius in metres. */
const overCart = (figure: Figure, cart: Pose, f: number): boolean => {
  const touches = ({ x, y }: Point, reach: number): boolean => {
    const local = rotate({ x: x - cart.x, y: y - cart.y }, -cart.angle);
    const [u, v] = [local.x / f, local.y / f];
    const dx = Math.max(CART_BOX.back - u, 0, u - CART_BOX.front);
    const dy = Math.max(-v, 0, v - CART_BOX.top);
    return Math.hypot(dx, dy) < reach;
  };
  // the standing figure has left the cart behind
  if (figure.kind === 'standing') return false;
  const { parts } = figure;
  return touches(parts.torso, REACH.torso) || touches(parts.head, REACH.head) || touches(parts.leg, REACH.leg);
};

const withCart = (figure: Figure, cart: Pose, scale: number): Figure => ({
  ...figure,
  cart,
  inCart: overCart(figure, cart, riderRadius(scale) / scale),
});

export const cartDeckFigure = (start: RiderPosition, scale: number): Figure => ({
  kind: 'seated',
  parts: aboardParts(start, DECK_SPRINGS, scale),
  cart: poseOf(start),
  inCart: true,
});

/** What sits on the deck at the start, and how, in a world with a cart or without one. */
export const deckOf = (
  cart: object | undefined,
): { readonly figure: (start: RiderPosition, scale: number) => Figure; readonly seat: Seat | undefined } =>
  cart ? { figure: cartDeckFigure, seat: aboardParts } : { figure: deckFigure, seat: undefined };

/** The rail `reach` metres short of its end. */
const stopPoint = (nodes: readonly TrackNode[], reach: number): RiderPosition => {
  const at = Math.max(0, (nodes.at(-1)?.distance ?? 0) - reach);
  const i = Math.max(
    1,
    nodes.findIndex((node) => node.distance >= at),
  );
  const from = nodes[i - 1];
  const to = nodes[i];
  if (!from || !to) throw new Error('a track needs two nodes');
  const k = (at - from.distance) / (to.distance - from.distance);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, heading: to.heading };
};

export interface CartRun {
  /** How far short of the end the stop is, in metres. */
  readonly reach: number;
  /** When the rider leaves the rail for good; infinite for a ride that ends sitting. */
  readonly leaveT: number;
  readonly stop: RiderPosition;
  /** When the rider reaches the stop on the way off the rail; the cart stays there and they go on. */
  readonly stopT: number | undefined;
  /** When the cart is at rest on the stop: later than `stopT` only if the rider got there in a hop. */
  readonly restT: number | undefined;
}

const past = (at: Point, stop: RiderPosition): boolean =>
  (at.x - stop.x) * Math.cos(stop.heading) + (at.y - stop.y) * Math.sin(stop.heading) >= 0;

// the takeoff of a landing, else the end of the ride
const leftAt = ({ time, dismount }: RideResult): number =>
  time - (dismount?.result === 'landed' ? dismount.airtime : 0);

const findRun = (ride: RideResult, nodes: readonly TrackNode[], reach: number): CartRun => {
  const stop = stopPoint(nodes, reach);
  const leaves = ride.dismount !== undefined || ride.outcome === 'flew-off';
  const leaveT = leaves ? leftAt(ride) : Number.POSITIVE_INFINITY;
  const end = nodes.at(-1) ?? stop;
  // the samples of a landed ride go on through the flight
  let i = ride.samples.length - 1;
  while (i >= 0 && (ride.samples[i]?.t ?? 0) > leaveT) i--;
  const leaving = ride.samples[i];
  if (!leaves || !leaving || !past(leaving, stop) || Math.hypot(leaving.x - end.x, leaving.y - end.y) > 1.5 * reach) {
    return { reach, leaveT, stop, stopT: undefined, restT: undefined };
  }
  while (i > 0 && past(ride.samples[i - 1] ?? leaving, stop)) i--;
  const stopT = ride.samples[i]?.t ?? leaveT;
  const hop = ride.hops.find(({ takeoffT, landingT }) => takeoffT < stopT && stopT < landingT);
  return { reach, leaveT, stop, stopT, restT: hop?.landingT ?? stopT };
};

const runs = new WeakMap<RideResult, { readonly reach: number; readonly run: CartRun }>();

export const cartRun = (ride: RideResult, nodes: readonly TrackNode[], scale: number): CartRun => {
  const reach = (CART_STOP * riderRadius(scale)) / scale;
  const known = runs.get(ride);
  if (known?.reach === reach) return known.run;
  const run = findRun(ride, nodes, reach);
  runs.set(ride, { reach, run });
  return run;
};

/** When the cart comes to stand for the rest of the ride: on the stop, or where its rider is thrown off. */
export const cartRestsAt = (ride: RideResult, nodes: readonly TrackNode[], scale: number): number => {
  const { leaveT, restT, stop } = cartRun(ride, nodes, scale);
  if (leaveT !== Number.POSITIVE_INFINITY) return Math.min(restT ?? leaveT, ride.time);
  // a ride that ends sitting stands from when the cart last came to the stop
  const { reach } = cartRun(ride, nodes, scale);
  const parked = (at: Point): boolean => past(at, stop) && Math.hypot(at.x - stop.x, at.y - stop.y) <= reach;
  let i = ride.samples.length;
  for (let at = ride.samples[i - 1]; at && parked(at); at = ride.samples[i - 1]) i--;
  return ride.samples[i]?.t ?? ride.time;
};

// a landing turns the ride to the new slope at once, which a whole cart would show as a jerk
const levelled = (ride: RideResult, rider: RiderPosition, t: number): RiderPosition => {
  const hop = ride.hops.find(({ takeoffT, landingT }) => t >= takeoffT && t < landingT);
  if (!hop) return rider;
  const window = Math.min(LEVEL_S, hop.airtime);
  const k = share((t - (hop.landingT - window)) / window);
  if (k === 0) return rider;
  const landing = riderAt(ride, hop.landingT);
  return { x: rider.x, y: rider.y, heading: rider.heading + wrapAngle(landing.heading - rider.heading) * k };
};

// the track turns at once where two segments join, which the whole cart would show as a jerk of the rider's head
const TURN_HALF_S = 0.08;
const TURN_SAMPLES = 8;

/**
 * The rail at `t` for a cart: its heading is eased over the joints of the stretch it is on, and is the ride's own at
 * both ends of the stretch, so a hop, the start and the stop are untouched.
 */
const carriedAt = (ride: RideResult, t: number, until: number): RiderPosition => {
  const at = levelled(ride, riderAt(ride, t), t);
  let from = 0;
  let to = until;
  for (const { takeoffT, landingT } of ride.hops) {
    if (t >= takeoffT && t < landingT) return at;
    if (landingT <= t) from = Math.max(from, landingT);
    // a moment before, as the ride already heads into the air at the takeoff itself
    else to = Math.min(to, takeoffT - 1e-6);
  }
  const half = Math.min(TURN_HALF_S, to - from);
  if (t >= to || half <= 0) return at;
  const turnAt = (near: number): number => wrapAngle(riderAt(ride, near).heading - at.heading);
  // past an end the turn goes on as its own mirror image, which leaves the end itself exact
  const mirrored = (near: number): number => {
    const end = near < from ? from : near > to ? to : undefined;
    return end === undefined ? turnAt(near) : 2 * turnAt(end) - turnAt(2 * end - near);
  };
  let turn = 0;
  for (let i = -TURN_SAMPLES; i <= TURN_SAMPLES; i++) turn += mirrored(t + (half * i) / TURN_SAMPLES);
  return { x: at.x, y: at.y, heading: at.heading + turn / (2 * TURN_SAMPLES + 1) };
};

const easedUntil = (ride: RideResult, { stopT, leaveT }: CartRun): number => stopT ?? Math.min(leaveT, ride.time);

const blend = (from: RiderPosition, to: RiderPosition, k: number): RiderPosition => ({
  x: from.x + (to.x - from.x) * k,
  y: from.y + (to.y - from.y) * k,
  heading: from.heading + wrapAngle(to.heading - from.heading) * k,
});

/** Where the cart is `elapsed` seconds into the ride. */
const cartAt = (ride: RideResult, run: CartRun, elapsed: number): RiderPosition => {
  const { reach, leaveT, stop, stopT, restT } = run;
  const t = Math.min(elapsed, leaveT, ride.time);
  const on = carriedAt(ride, t, easedUntil(ride, run));
  if (stopT !== undefined && restT !== undefined) {
    if (elapsed < stopT) return on;
    if (elapsed >= restT) return stop;
    return blend(on, stop, share((elapsed - stopT) / (restT - stopT)));
  }
  // a ride that ends on the rail short of the buffer stops short of it with the rider in
  const sitting = leaveT === Number.POSITIVE_INFINITY && past(on, stop);
  return sitting && Math.hypot(on.x - stop.x, on.y - stop.y) <= reach ? stop : on;
};

const moved = (figure: Figure, dx: number, dy: number): Figure => {
  if (figure.kind !== 'seated' || (dx === 0 && dy === 0)) return figure;
  const move = (pose: Pose): Pose => ({ ...pose, x: pose.x + dx, y: pose.y + dy });
  const { landing } = figure;
  return {
    ...figure,
    parts: mapParts(figure.parts, move),
    ...(landing && { landing: { ...landing, farLeg: move(landing.farLeg) } }),
  };
};

/** How far ahead of the flight a landing rider is drawn; never past where they touch down. */
const pushOff = (ride: RideResult, nodes: readonly TrackNode[], x: number, since: number, f: number): number => {
  const end = nodes.at(-1);
  const down = ride.samples.at(-1);
  if (!end || !down) return 0;
  return Math.max(0, Math.min(end.x + CLEAR_AHEAD * f, down.x) - x) * share(since / PUSH_OFF_S);
};

/** How far out of the cart the rider is at `t`, from 0 to 1. */
const climbed = (ride: RideResult, { stopT, leaveT }: CartRun, t: number): number => {
  if (stopT === undefined || t < stopT) return 0;
  const climb = leaveT - stopT;
  return Math.min(1, (t - stopT) / (ride.dismount ? climb : Math.max(climb, THROWN_CLIMB_S)));
};

/** The rider of a cart before the end of the ride takes them off the rail: in the cart, or climbing out of it. */
const onRail = (
  { ride, motion }: RideFigure,
  run: CartRun,
  cart: Pose,
  playback: Playback,
  elapsed: number,
  held: number,
  scale: number,
): Figure => {
  const { leaveT } = run;
  const springs = motion(playback.phase === 'ride' ? elapsed : ride.time + held);
  // a ride that ends sitting keeps the rider in the cart, wherever that stops
  const rider =
    leaveT === Number.POSITIVE_INFINITY || !('rider' in playback)
      ? { x: cart.x, y: cart.y, heading: cart.angle }
      : carriedAt(ride, elapsed, easedUntil(ride, run));
  return { kind: 'seated', parts: climbingParts(rider, springs, scale, climbed(ride, run, elapsed)) };
};

/** `figureAt` for a world whose rider goes in a cart; the cart is in the figure. */
export const cartFigureAt = (
  input: RideFigure,
  nodes: readonly TrackNode[],
  playback: Playback,
  elapsed: number,
  held: number,
  scale: number,
): Figure => {
  const { ride } = input;
  const run = cartRun(ride, nodes, scale);
  const cart = poseOf(cartAt(ride, run, elapsed));
  // a ride that ends sitting has nowhere to leave to, even long after it
  if (run.leaveT === Number.POSITIVE_INFINITY || elapsed < run.leaveT)
    return withCart(onRail(input, run, cart, playback, elapsed, held, scale), cart, scale);
  const out = climbed(ride, run, run.leaveT);
  const seat: Seat = (at, springs) => climbingParts(at, springs, scale, out);
  if (playback.phase !== 'ride')
    return withCart(figureAt({ ...input, seat }, playback, elapsed, held, scale), cart, scale);
  // a landing goes as from a slide: the height the climb added dies out in the flight, and so does the push off
  const figure = figureAt(input, playback, elapsed, held, scale);
  const fade = Math.min(RISE_FADE_S, (ride.dismount?.airtime ?? 0) - SETTLE_S);
  const left = 1 - share((elapsed - run.leaveT) / fade);
  const f = riderRadius(scale) / scale;
  const ahead = 'rider' in playback ? pushOff(ride, nodes, playback.rider.x, elapsed - run.leaveT, f) : 0;
  return withCart(moved(figure, ahead, EXIT_LIFT * left * f), cart, scale);
};
