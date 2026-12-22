import { groundYOf, type Point, type TrackNode } from './track';

export type Outcome = 'finished' | 'flew-off' | 'stalled' | 'timeout';

export interface RideParams {
  readonly gravity: number;
  readonly friction: number;
  readonly drag: number;
  readonly startSpeed: number;
  readonly dt: number;
  readonly maxTime: number;
}

export interface RideSample extends Point {
  readonly t: number;
  readonly speed: number;
  readonly heading: number;
}

export interface Hop {
  readonly takeoffT: number;
  readonly landingT: number;
  readonly airtime: number;
}

export interface Dismount {
  readonly result: 'landed' | 'fell';
  readonly impactSpeed: number;
  readonly impactAngle: number;
  readonly airtime: number;
}

export interface RideResult {
  readonly outcome: Outcome;
  readonly distance: number;
  readonly topSpeed: number;
  readonly time: number;
  readonly samples: readonly RideSample[];
  readonly hops: readonly Hop[];
  readonly exitVelocity: Point;
  readonly dismount: Dismount | undefined;
}

export const needsRagdoll = ({ outcome, dismount }: Pick<RideResult, 'outcome' | 'dismount'>): boolean =>
  outcome === 'flew-off' || dismount?.result === 'fell';

export const DEFAULT_RIDE: RideParams = {
  gravity: 9.81,
  friction: 0.05,
  drag: 0.01,
  startSpeed: 0.5,
  dt: 1 / 120,
  maxTime: 60,
};

const STALL_SPEED = 0.05;
export const LANDING_MAX_ANGLE = (30 * Math.PI) / 180;
const INTERSECTION_EPSILON = 1e-9;
// the fast tail of finishing speeds falls
export const DISMOUNT_MAX_SPEED = 10;
// a flat impact near the speed limit skids instead of landing; steep drops are fine because the track end is always high
export const DISMOUNT_MIN_ANGLE = (30 * Math.PI) / 180;

interface Span {
  readonly from: TrackNode;
  readonly to: TrackNode;
  readonly curvature: number;
}

interface Landing {
  readonly fraction: number;
  readonly spanIndex: number;
  readonly distance: number;
  readonly point: Point;
  readonly angle: number;
  readonly speed: number;
  readonly time: number;
}

const curvatureAt = (to: TrackNode, next: TrackNode | undefined): number => {
  if (!next) return 0;
  return (next.heading - to.heading) / (next.distance - to.distance);
};

const toSpans = (nodes: readonly TrackNode[]): Span[] => {
  const spans: Span[] = [];
  nodes.forEach((to, i) => {
    const from = nodes[i - 1];
    if (from) spans.push({ from, to, curvature: curvatureAt(to, nodes[i + 1]) });
  });
  return spans;
};

const pointOn = (span: Span, s: number): Point => {
  const k = (s - span.from.distance) / (span.to.distance - span.from.distance);
  return { x: span.from.x + (span.to.x - span.from.x) * k, y: span.from.y + (span.to.y - span.from.y) * k };
};

const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;

interface LandingQuery {
  readonly from: Point;
  readonly to: Point;
  readonly flightVelocity: Point;
  readonly elapsed: number;
  readonly dt: number;
  readonly gravity: number;
  readonly takeoffDistance: number;
  readonly spans: readonly Span[];
}

const landingOn = ({
  from,
  to,
  flightVelocity,
  elapsed,
  dt,
  gravity,
  takeoffDistance,
  spans,
}: LandingQuery): Landing | undefined => {
  const flightStep = { x: to.x - from.x, y: to.y - from.y };
  let first: Landing | undefined;

  spans.forEach((span, spanIndex) => {
    const trackStep = { x: span.to.x - span.from.x, y: span.to.y - span.from.y };
    const denominator = cross(flightStep, trackStep);
    if (Math.abs(denominator) <= INTERSECTION_EPSILON) return;
    const offset = { x: span.from.x - from.x, y: span.from.y - from.y };
    const fraction = cross(offset, trackStep) / denominator;
    const trackFraction = cross(offset, flightStep) / denominator;
    const distance = span.from.distance + trackFraction * (span.to.distance - span.from.distance);
    if (
      fraction <= INTERSECTION_EPSILON ||
      fraction > 1 + INTERSECTION_EPSILON ||
      trackFraction < -INTERSECTION_EPSILON ||
      trackFraction > 1 + INTERSECTION_EPSILON ||
      distance <= takeoffDistance + INTERSECTION_EPSILON ||
      (first && fraction >= first.fraction)
    ) {
      return;
    }

    const time = elapsed + fraction * dt;
    const velocity = { x: flightVelocity.x, y: flightVelocity.y - gravity * time };
    const angle = Math.atan2(
      Math.sin(Math.atan2(velocity.y, velocity.x) - span.to.heading),
      Math.cos(Math.atan2(velocity.y, velocity.x) - span.to.heading),
    );
    const upwardNormalVelocity = -velocity.x * Math.sin(span.to.heading) + velocity.y * Math.cos(span.to.heading);
    if (upwardNormalVelocity >= 0) return;

    first = {
      fraction,
      spanIndex,
      distance,
      point: { x: from.x + fraction * flightStep.x, y: from.y + fraction * flightStep.y },
      angle,
      speed: Math.hypot(velocity.x, velocity.y),
      time,
    };
  });
  return first;
};

interface FlightParams {
  readonly gravity: number;
  readonly dt: number;
  readonly maxTime: number;
  readonly takeoffDistance: number;
  readonly minTrackY: number;
  readonly minTrackX: number;
  readonly maxTrackX: number;
}

type FlightResult =
  | { readonly kind: 'landed'; readonly landing: Landing; readonly samples: readonly RideSample[] }
  | {
      readonly kind: 'crash';
    };

const fly = (takeoff: RideSample, velocity: Point, spans: readonly Span[], params: FlightParams): FlightResult => {
  let flightTime = 0;
  let previous: Point = takeoff;
  const samples: RideSample[] = [takeoff];

  while (takeoff.t + flightTime < params.maxTime) {
    const nextFlightTime = flightTime + params.dt;
    const next = {
      x: takeoff.x + velocity.x * nextFlightTime,
      y: takeoff.y + velocity.y * nextFlightTime - 0.5 * params.gravity * nextFlightTime * nextFlightTime,
    };
    const landing = landingOn({
      from: previous,
      to: next,
      flightVelocity: velocity,
      elapsed: flightTime,
      dt: params.dt,
      gravity: params.gravity,
      takeoffDistance: params.takeoffDistance,
      spans,
    });
    if (landing) {
      if (Math.abs(landing.angle) > LANDING_MAX_ANGLE) return { kind: 'crash' };
      return { kind: 'landed', landing, samples };
    }

    flightTime = nextFlightTime;
    const speed = Math.hypot(velocity.x, velocity.y - params.gravity * flightTime);
    samples.push({
      ...next,
      t: takeoff.t + flightTime,
      speed,
      heading: Math.atan2(velocity.y - params.gravity * flightTime, velocity.x),
    });
    previous = next;
    if (
      (next.y < params.minTrackY && velocity.y - params.gravity * flightTime <= 0) ||
      (velocity.x >= 0 && next.x > params.maxTrackX) ||
      (velocity.x <= 0 && next.x < params.minTrackX)
    ) {
      break;
    }
  }
  return { kind: 'crash' };
};

interface DismountFlight {
  readonly dismount: Dismount;
  readonly samples: readonly RideSample[];
}

const dismountFlight = (
  takeoff: RideSample,
  velocity: Point,
  nodes: readonly TrackNode[],
  { gravity, dt }: RideParams,
): DismountFlight => {
  const groundY = groundYOf(nodes);
  const airtime = (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * gravity * (takeoff.y - groundY))) / gravity;
  const velocityAt = (tau: number): Point => ({ x: velocity.x, y: velocity.y - gravity * tau });
  const impact = velocityAt(airtime);
  const impactSpeed = Math.hypot(impact.x, impact.y);
  const impactAngle = Math.atan2(-impact.y, Math.abs(impact.x));
  // within MAX_PIECES the last heading stays below the vertical, so the flight leaves the track end forward
  const landed = impactSpeed <= DISMOUNT_MAX_SPEED && impactAngle >= DISMOUNT_MIN_ANGLE;
  const sampleAt = (tau: number, y: number): RideSample => {
    const at = velocityAt(tau);
    return {
      x: takeoff.x + velocity.x * tau,
      y,
      t: takeoff.t + tau,
      speed: Math.hypot(at.x, at.y),
      heading: Math.atan2(at.y, at.x),
    };
  };
  const samples: RideSample[] = [];
  if (landed) {
    for (let k = 1; k * dt < airtime; k++) {
      const tau = k * dt;
      samples.push(sampleAt(tau, takeoff.y + velocity.y * tau - 0.5 * gravity * tau * tau));
    }
    samples.push(sampleAt(airtime, groundY));
  }
  return { dismount: { result: landed ? 'landed' : 'fell', impactSpeed, impactAngle, airtime }, samples };
};

export const simulateRide = (nodes: readonly TrackNode[], params: RideParams = DEFAULT_RIDE): RideResult => {
  const spans = toSpans(nodes);
  const first = spans[0];
  if (!first) throw new Error('track needs at least one segment');

  const { gravity: g, friction, drag, dt } = params;
  const samples: RideSample[] = [];
  const hops: Hop[] = [];
  const minTrackY = Math.min(...nodes.map((node) => node.y));
  const minTrackX = Math.min(...nodes.map((node) => node.x));
  const maxTrackX = Math.max(...nodes.map((node) => node.x));
  let span = first;
  let index = 0;
  let s = 0;
  let v = params.startSpeed;
  let t = 0;
  let top = v;

  const sample = (): void => {
    const point = pointOn(span, s);
    samples.push({ ...point, t, speed: v, heading: span.to.heading });
  };

  const finish = (outcome: Outcome, dismount?: Dismount): RideResult => {
    sample();
    return {
      outcome,
      distance: s,
      topSpeed: top,
      time: t,
      samples,
      hops,
      exitVelocity: { x: Math.cos(span.to.heading) * v, y: Math.sin(span.to.heading) * v },
      dismount,
    };
  };

  while (t < params.maxTime) {
    sample();
    const theta = span.to.heading;
    const accel = -g * Math.sin(theta) - friction * g * Math.cos(theta) - drag * v * v;
    v += accel * dt;
    s += v * dt;
    t += dt;
    top = Math.max(top, v);

    if (v <= STALL_SPEED && accel <= 0) return finish(g * Math.cos(theta) <= 0 ? 'flew-off' : 'stalled');
    while (s >= span.to.distance) {
      if (g * Math.cos(span.to.heading) + v * v * span.curvature <= 0) {
        s = span.to.distance;
        const takeoff = pointOn(span, s);
        const takeoffSample: RideSample = { ...takeoff, t, speed: v, heading: span.to.heading };
        const velocity = { x: Math.cos(span.to.heading) * v, y: Math.sin(span.to.heading) * v };
        const flight = fly(takeoffSample, velocity, spans, {
          gravity: g,
          dt,
          maxTime: params.maxTime,
          takeoffDistance: s,
          minTrackY,
          minTrackX,
          maxTrackX,
        });
        if (flight.kind === 'crash') return finish('flew-off');
        const { landing } = flight;
        const landingSpan = spans[landing.spanIndex];
        if (!landingSpan) return finish('flew-off');
        const landingSpeed = landing.speed * Math.cos(landing.angle);
        if (!Number.isFinite(landingSpeed)) return finish('flew-off');
        samples.push(...flight.samples);
        hops.push({
          takeoffT: t,
          landingT: t + landing.time,
          airtime: landing.time,
        });
        span = landingSpan;
        index = landing.spanIndex;
        s = landing.distance;
        t += landing.time;
        v = landingSpeed;
        top = Math.max(top, v);
        break;
      }
      const next = spans[index + 1];
      if (!next) {
        s = span.to.distance;
        const exitVelocity = { x: Math.cos(span.to.heading) * v, y: Math.sin(span.to.heading) * v };
        const takeoff: RideSample = { ...pointOn(span, s), t, speed: v, heading: span.to.heading };
        const { dismount, samples: flight } = dismountFlight(takeoff, exitVelocity, nodes, params);
        const ride = finish('finished', dismount);
        samples.push(...flight);
        return dismount.result === 'landed' ? { ...ride, time: t + dismount.airtime } : ride;
      }
      span = next;
      index++;
    }
  }
  return finish('timeout');
};
