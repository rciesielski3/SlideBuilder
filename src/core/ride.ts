import type { Point, TrackNode } from './track';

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

export interface RideResult {
  readonly outcome: Outcome;
  readonly distance: number;
  readonly topSpeed: number;
  readonly time: number;
  readonly samples: readonly RideSample[];
  readonly hops: readonly Hop[];
  readonly exitVelocity: Point;
}

export const DEFAULT_RIDE: RideParams = {
  gravity: 9.81,
  friction: 0.05,
  drag: 0.01,
  startSpeed: 0.5,
  dt: 1 / 120,
  maxTime: 60,
};

const STALL_SPEED = 0.05;
export const LANDING_MAX_ANGLE = (25 * Math.PI) / 180;
const INTERSECTION_EPSILON = 1e-9;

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

const landingOn = (
  from: Point,
  to: Point,
  flightVelocity: Point,
  elapsed: number,
  dt: number,
  gravity: number,
  takeoffDistance: number,
  spans: readonly Span[],
): Landing | undefined => {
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
    const previous = samples.at(-1);
    if (previous?.t === t && previous.x === point.x && previous.y === point.y) return;
    samples.push({ ...point, t, speed: v, heading: span.to.heading });
  };

  const finish = (outcome: Outcome): RideResult => {
    sample();
    return {
      outcome,
      distance: s,
      topSpeed: top,
      time: t,
      samples,
      hops,
      exitVelocity: { x: Math.cos(span.to.heading) * v, y: Math.sin(span.to.heading) * v },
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
        const takeoffT = t;
        const velocity = { x: Math.cos(span.to.heading) * v, y: Math.sin(span.to.heading) * v };
        let flightTime = 0;
        let previous = takeoff;
        const flightSamples: RideSample[] = [{ ...takeoff, t: takeoffT, speed: v, heading: span.to.heading }];
        let landing: Landing | undefined;
        let landingSpan: Span | undefined;

        while (t + flightTime < params.maxTime) {
          const nextFlightTime = flightTime + dt;
          const next = {
            x: takeoff.x + velocity.x * nextFlightTime,
            y: takeoff.y + velocity.y * nextFlightTime - 0.5 * g * nextFlightTime * nextFlightTime,
          };
          const found = landingOn(previous, next, velocity, flightTime, dt, g, s, spans);
          if (found) {
            if (Math.abs(found.angle) > LANDING_MAX_ANGLE) return finish('flew-off');
            landing = found;
            landingSpan = spans[found.spanIndex];
            break;
          }

          flightTime = nextFlightTime;
          const speed = Math.hypot(velocity.x, velocity.y - g * flightTime);
          flightSamples.push({
            ...next,
            t: takeoffT + flightTime,
            speed,
            heading: Math.atan2(velocity.y - g * flightTime, velocity.x),
          });
          previous = next;
          if (
            (next.y < minTrackY && velocity.y - g * flightTime <= 0) ||
            (velocity.x >= 0 && next.x > maxTrackX) ||
            (velocity.x <= 0 && next.x < minTrackX)
          ) {
            break;
          }
        }

        if (!landing || !landingSpan) return finish('flew-off');

        const landingSpeed = landing.speed * Math.cos(landing.angle);
        if (!Number.isFinite(landingSpeed)) return finish('flew-off');
        samples.push(...flightSamples);
        samples.push({
          ...landing.point,
          t: takeoffT + landing.time,
          speed: landingSpeed,
          heading: landingSpan.to.heading,
        });
        hops.push({
          takeoffT,
          landingT: takeoffT + landing.time,
          airtime: landing.time,
        });
        span = landingSpan;
        index = landing.spanIndex;
        s = landing.distance;
        t = takeoffT + landing.time;
        v = landingSpeed;
        top = Math.max(top, v);
        break;
      }
      const next = spans[index + 1];
      if (!next) {
        s = span.to.distance;
        return finish('finished');
      }
      span = next;
      index++;
    }
  }
  return finish('timeout');
};
