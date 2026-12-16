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

export interface RideResult {
  readonly outcome: Outcome;
  readonly distance: number;
  readonly topSpeed: number;
  readonly time: number;
  readonly samples: readonly RideSample[];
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

interface Span {
  readonly from: TrackNode;
  readonly to: TrackNode;
  readonly curvature: number;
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

export const simulateRide = (nodes: readonly TrackNode[], params: RideParams = DEFAULT_RIDE): RideResult => {
  const spans = toSpans(nodes);
  const first = spans[0];
  if (!first) throw new Error('track needs at least one segment');

  const { gravity: g, friction, drag, dt } = params;
  const samples: RideSample[] = [];
  let span = first;
  let index = 0;
  let s = 0;
  let v = params.startSpeed;
  let t = 0;
  let top = v;

  const sample = (): void => {
    samples.push({ ...pointOn(span, s), t, speed: v, heading: span.to.heading });
  };

  const finish = (outcome: Outcome): RideResult => {
    sample();
    return {
      outcome,
      distance: s,
      topSpeed: top,
      time: t,
      samples,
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
        return finish('flew-off');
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
