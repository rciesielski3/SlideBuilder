import { describe, expect, it, vi } from 'vitest';
import {
  buildTrack,
  groundYOf,
  MAX_PIECES,
  needsRagdoll,
  PIECES,
  playbackAt,
  riderAt,
  simulateRagdoll,
  TRACK_START,
  type DraftRun,
  type LevelContext,
  type PieceKind,
  type Point,
  type Pose,
  type Ragdoll,
  type TrackNode,
} from '../../core';
import { levelContext } from '../../core/levels';
import { createRng } from '../../core/utils/rng';
import { SKINS } from '../../content/skins';
import { themeOf } from '../../content/themes';
import { WORLDS } from '../../content/worlds';
import { cartArt } from '../lookArt/cart';
import { paintedSpots } from '../lookArt/recordingContext';
import { BUFFER as PAINTED_BUFFER } from '../paintBackdrop';
import { headOutline, deckHeadTop, RIDER_ART } from '../riderArt';
import { aboardParts, CART_STOP, cartDeckFigure, cartFigureAt, cartRestsAt, cartRun, deckOf, EXIT_LIFT } from './cart';
import { hudLayout, worldInsets } from './layout';
import { prepareRide } from './prepareRide';
import { RAIL } from './rail';
import {
  deckFigure,
  DRAW_ORDER,
  figureAt,
  HEAD_UNIT,
  rideMotion,
  riderRadius,
  seatedParts,
  STANDING_UNIT,
  type Figure,
  type PartName,
} from './riderPose';
import { buildView, MAX_BUILD_SCALE, MIN_PLAYBACK_SCALE } from './view';

vi.setConfig({ testTimeout: 60_000 });

const cart = themeOf('mine').cart;
if (!cart) throw new Error('the mine has no cart');

const KINDS = Object.keys(PIECES) as PieceKind[];
const SCALES = [MIN_PLAYBACK_SCALE, MAX_BUILD_SCALE];
// the furthest a rail may show between a wheel and the ride line, or a wheel may sink into it; the rail is 10 dp thick
const WHEEL_GAP_DP = 3.5;
const WHEEL_AT = 0.25;
// the buffer, dp from the end of the rail: back to front along it, and its top and bottom above it
const BUFFER = {
  from: PAINTED_BUFFER.post.x,
  to: PAINTED_BUFFER.post.x + PAINTED_BUFFER.post.width,
  top: -PAINTED_BUFFER.post.y,
  bottom: -(PAINTED_BUFFER.post.y + PAINTED_BUFFER.post.height),
};
// half the ink edge of the buffer
const BUFFER_INK_DP = PAINTED_BUFFER.ink / 2;
// the rounded end of the rail: its radius, the middle of it that far under the ride line
const RAIL_END_DP = RAIL.width / 2;
// how deep the ink edge of the climbing rider may brush the tip of the buffer
const BRUSH_DP = 1;
const SHORT_FLIGHT_S = 0.22;

const artSpots = paintedSpots(cartArt(cart).paint);

const randomTracks = (count: number): PieceKind[][] => {
  const rng = createRng(11);
  return Array.from({ length: count }, () =>
    Array.from(
      { length: 1 + Math.floor(rng() * MAX_PIECES) },
      () => KINDS[Math.floor(rng() * KINDS.length)] ?? 'straight',
    ),
  );
};

// the mine of the plan: heavier, rougher and thinner air, which makes other hops and flights
const MINE = { gravityScale: 1.5, frictionScale: 2, dragScale: 0.5 };

const lastLevelContext = (w: number, mine: boolean): LevelContext[] => {
  const world = WORLDS[w];
  const level = world?.levels.at(-1);
  if (!world || !level) return [];
  const context = levelContext(
    world,
    mine ? { ...level, physics: MINE, start: { startHeadingDeg: -20, startSpeed: 0.5 } } : level,
  );
  return [{ ...context, pieces: KINDS, budget: MAX_PIECES }];
};

const ridden = (context: LevelContext, seed: number): DraftRun[] => {
  const tracks = [...KINDS.flatMap((a) => KINDS.map((b) => [a, a, b])), ...randomTracks(seed)];
  return tracks.flatMap((pieces) => prepareRide({ pieces }, context) ?? []);
};

const slideRuns: readonly DraftRun[] = WORLDS.flatMap((_, w) =>
  lastLevelContext(w, false).flatMap((context) => ridden(context, 150 + w)),
);
const runs: readonly DraftRun[] = [
  ...slideRuns,
  ...lastLevelContext(0, true).flatMap((context) => ridden(context, 150)),
];

const ofKind = (kind: 'landed' | 'fell' | 'flew-off' | 'stalled', from = runs): DraftRun[] =>
  from.filter(({ ride }) => (ride.dismount?.result ?? ride.outcome) === kind);

const crashes = new Map<DraftRun, Ragdoll | undefined>();
const crashOf = (run: DraftRun): Ragdoll | undefined => {
  if (!crashes.has(run)) {
    crashes.set(run, needsRagdoll(run.ride) ? simulateRagdoll(run.nodes, run.ride, undefined, run.params) : undefined);
  }
  return crashes.get(run);
};

// falls are slow to simulate
const SOME: readonly DraftRun[] = [slideRuns, runs.slice(slideRuns.length)].flatMap((from) => [
  ...ofKind('landed', from).slice(0, 40),
  ...ofKind('fell', from).slice(0, 8),
  ...ofKind('flew-off', from).slice(0, 16),
  ...ofKind('stalled', from).slice(0, 8),
]);

const drawer = (run: DraftRun, scale: number): ((t: number) => Figure) => {
  const { ride, nodes } = run;
  const crash = crashOf(run);
  const input = { ride, crash, motion: rideMotion(ride), groundY: groundYOf(nodes) };
  return (t) => cartFigureAt(input, nodes, playbackAt(ride, crash, t, run.params.gravity), t, 0, scale);
};

const endOf = (run: DraftRun): number => run.ride.time + (crashOf(run)?.crashEnd ?? 0.1);

const toSegment = (p: Point, a: Point, b: Point): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy);
};

const toRail = (p: Point, nodes: readonly TrackNode[]): number =>
  Math.min(...nodes.slice(1).map((b, i) => toSegment(p, nodes[i] ?? b, b)));

const wheels = ({ x, y, angle }: Pose, scale: number): Point[] => {
  const reach = (WHEEL_AT * riderRadius(scale)) / scale;
  return [-1, 1].map((side) => ({ x: x + side * reach * Math.cos(angle), y: y + side * reach * Math.sin(angle) }));
};

const cartOf = (figure: Figure): Pose => {
  if (!figure.cart) throw new Error('no cart');
  return figure.cart;
};

/** A spot of a part or of the cart in the world, from art coordinates with y down. */
const place = (pose: Pose, x: number, y: number, unit: number): Point => ({
  x: pose.x + (x * Math.cos(pose.angle) + y * Math.sin(pose.angle)) * unit,
  y: pose.y + (x * Math.sin(pose.angle) - y * Math.cos(pose.angle)) * unit,
});

const partSpots = Object.fromEntries(DRAW_ORDER.map((name) => [name, paintedSpots(RIDER_ART[name].paint)])) as Record<
  PartName,
  ReturnType<typeof paintedSpots>
>;

/** How deep, at worst, the torso of a landing rider reaches into the buffer and into the rounded end of the rail, in dp. */
const depths = (run: DraftRun, scale: number): { buffer: number; rail: number } => {
  const end = run.nodes.at(-1);
  if (!end) throw new Error('no end');
  const [cos, sin] = [Math.cos(end.heading), Math.sin(end.heading)];
  const unit = (STANDING_UNIT * riderRadius(scale)) / scale;
  const { stopT, leaveT } = cartRun(run.ride, run.nodes, scale);
  const draw = drawer(run, scale);
  const worst = { buffer: 0, rail: 0 };
  for (let t = stopT ?? leaveT; t < run.ride.time; t += 1 / 120) {
    const figure = draw(t);
    if (figure.kind !== 'seated') throw new Error('not seated');
    for (const { x, y, r } of partSpots.torso) {
      const at = place(figure.parts.torso, x, y, unit);
      const u = ((at.x - end.x) * cos + (at.y - end.y) * sin) * scale;
      const v = ((at.y - end.y) * cos - (at.x - end.x) * sin) * scale;
      const reach = r * unit * scale;
      const box = Math.hypot(
        Math.max(BUFFER.from - BUFFER_INK_DP - u, 0, u - BUFFER.to - BUFFER_INK_DP),
        Math.max(BUFFER.bottom - BUFFER_INK_DP - v, 0, v - BUFFER.top - BUFFER_INK_DP),
      );
      worst.buffer = Math.max(worst.buffer, reach - box);
      worst.rail = Math.max(worst.rail, reach + RAIL_END_DP - Math.hypot(Math.max(0, u), v + RAIL_END_DP));
    }
  }
  return worst;
};

describe('the rides tried', () => {
  it('cover landings, falls, throws off the rail and stalls', () => {
    for (const kind of ['landed', 'fell', 'flew-off', 'stalled'] as const) {
      expect(ofKind(kind).length, kind).toBeGreaterThan(10);
    }
  });
});

describe('the cart on the rail', () => {
  it.each(SCALES)('has both wheels on the ride line at the start of every track, at %f dp a metre', (scale) => {
    for (const kind of KINDS) {
      const nodes = buildTrack({ ...TRACK_START, pieces: [kind, kind] });
      const [start] = nodes;
      if (!start) throw new Error('no start');
      for (const wheel of wheels(cartOf(cartDeckFigure(start, scale)), scale)) {
        // the rear wheel hangs back over the deck
        const onDeck = { x: start.x - 1, y: start.y - Math.tan(start.heading) };
        expect(Math.min(toRail(wheel, nodes), toSegment(wheel, onDeck, start)) * scale).toBeLessThanOrEqual(
          WHEEL_GAP_DP,
        );
      }
    }
  });

  it.each(SCALES)('keeps both wheels on the rail all the way along every piece, at %f dp a metre', (scale) => {
    let worst = 0;
    for (const run of runs) {
      const draw = drawer({ ...run, ride: { ...run.ride, outcome: 'stalled', dismount: undefined } }, scale);
      // the samples of a landing go on through its flight
      const { leaveT } = cartRun(run.ride, run.nodes, scale);
      const reach = (riderRadius(scale) * CART_STOP) / scale;
      const hops = run.ride.hops;
      const last = run.nodes.at(-1)?.distance ?? 0;
      for (let t = 0; t < Math.min(run.ride.time, leaveT); t += 1 / 30) {
        if (hops.some(({ takeoffT, landingT }) => t > takeoffT - 0.05 && t < landingT + 0.05)) continue;
        const pose = cartOf(draw(t));
        // the two ends of the rail, where a wheel hangs over
        const near = run.nodes.find((n) => Math.hypot(n.x - pose.x, n.y - pose.y) < 0.2)?.distance;
        if (near !== undefined && near > last - reach / 3) continue;
        const [first] = run.nodes;
        if (first && Math.hypot(first.x - pose.x, first.y - pose.y) < reach / 2) continue;
        for (const wheel of wheels(pose, scale)) worst = Math.max(worst, toRail(wheel, run.nodes) * scale);
      }
    }
    expect(worst).toBeLessThanOrEqual(WHEEL_GAP_DP);
  });

  it.each(SCALES)('leaves the rail on a hop with the rider still in it, at %f dp a metre', (scale) => {
    const hopping = SOME.filter(({ ride }) => ride.hops.length > 0);
    expect(hopping.length).toBeGreaterThan(5);
    for (const run of hopping) {
      const draw = drawer(run, scale);
      const { leaveT, stopT } = cartRun(run.ride, run.nodes, scale);
      const motion = rideMotion(run.ride);
      for (const { takeoffT, landingT, airtime } of run.ride.hops) {
        for (let t = takeoffT; t < Math.min(landingT, stopT ?? leaveT); t += 1 / 120) {
          const figure = draw(t);
          const at = playbackAt(run.ride, undefined, t, run.params.gravity);
          if (at.phase !== 'ride' || figure.kind !== 'seated') throw new Error('not riding');
          const pose = cartOf(figure);
          expect([pose.x, pose.y]).toEqual([at.rider.x, at.rider.y]);
          // the ride's own heading in the air, up to the turn to the slope it lands on
          if (t < landingT - Math.min(0.12, airtime)) expect(pose.angle).toBe(at.rider.heading);
          expect(figure.parts).toEqual(aboardParts({ ...at.rider, heading: pose.angle }, motion(t), scale));
        }
      }
    }
  });

  it.each(SCALES)('never jumps, at take-off, landing, the stop or the end, at %f dp a metre', (scale) => {
    // dp in a thousandth of a second, on top of what the ride itself moves in it; the measured worst, rounded up
    const step = 1 / 1000;
    const limits = { torso: 2, head: 3.5, leg: 4 } as const;
    const cartLimit = 0.5;
    const turn = 0.12;
    for (const run of SOME.filter((_, i) => i % 3 === 0)) {
      const draw = drawer(run, scale);
      let before: Figure | undefined;
      let was = riderAt(run.ride, 0);
      for (let t = 0; t < endOf(run); t += step) {
        const figure = draw(t);
        const is = riderAt(run.ride, Math.min(t, run.ride.time));
        const [dx, dy] = [is.x - was.x, is.y - was.y];
        if (before?.kind === 'seated' && figure.kind === 'seated') {
          for (const name of ['torso', 'head', 'leg'] as const) {
            const [a, b] = [before.parts[name], figure.parts[name]];
            expect(Math.hypot(b.x - a.x - dx, b.y - a.y - dy) * scale, `${name} at ${String(t)}`).toBeLessThan(
              limits[name],
            );
          }
        }
        if (before) {
          const [a, b] = [cartOf(before), cartOf(figure)];
          const excess = (Math.hypot(b.x - a.x, b.y - a.y) - Math.hypot(dx, dy)) * scale;
          expect(excess, `cart at ${String(t)}`).toBeLessThan(cartLimit);
          expect(Math.abs(Math.sin(b.angle - a.angle)), `cart turn at ${String(t)}`).toBeLessThan(turn);
        }
        before = figure;
        was = is;
      }
    }
  });
});

describe('the turn of a cart where the track turns', () => {
  // dp a frame by which the head may outrun the slide's on one and the same track, as over a crest it must: it sits
  // high above the rail; the measured worst, rounded up
  it.each([
    [60, 1.25],
    [120, 0.6],
  ])('moves the head no further in a frame than on a slide, at %i fps', (rate, ownTrack) => {
    for (const scale of SCALES) {
      const worst = { slide: 0, cart: 0 };
      for (const run of runs) {
        const { ride, nodes } = run;
        const input = { ride, crash: undefined, motion: rideMotion(ride), groundY: groundYOf(nodes) };
        const { stopT, leaveT } = cartRun(ride, nodes, scale);
        const own = { slide: 0, cart: 0 };
        let before: { slide: Point; cart: Point } | undefined;
        for (let t = 0; t < Math.min(stopT ?? leaveT, ride.time); t += 1 / rate) {
          // a hop and its landing are not a turn of the rail
          if (ride.hops.some(({ takeoffT, landingT }) => t >= takeoffT - 2 / rate && t <= landingT + 3 / rate)) {
            before = undefined;
            continue;
          }
          const playback = playbackAt(ride, undefined, t, run.params.gravity);
          const slide = figureAt(input, playback, t, 0, scale);
          const inCart = cartFigureAt(input, nodes, playback, t, 0, scale);
          if (slide.kind !== 'seated' || inCart.kind !== 'seated') throw new Error('not seated');
          const now = { slide: slide.parts.head, cart: inCart.parts.head };
          if (before) {
            for (const key of ['slide', 'cart'] as const) {
              own[key] = Math.max(own[key], Math.hypot(now[key].x - before[key].x, now[key].y - before[key].y) * scale);
            }
          }
          before = now;
        }
        expect(own.cart - own.slide, `track of ${String(run.ride.time)} s`).toBeLessThanOrEqual(ownTrack);
        worst.slide = Math.max(worst.slide, own.slide);
        worst.cart = Math.max(worst.cart, own.cart);
      }
      expect(worst.cart).toBeLessThanOrEqual(worst.slide);
    }
  });
});

describe('when a cart comes to stand', () => {
  const scale = MAX_BUILD_SCALE;

  it('is when it reaches the stop, before the rider takes off or falls', () => {
    for (const run of [...ofKind('landed').slice(0, 20), ...ofKind('fell').slice(0, 8)]) {
      const rest = cartRestsAt(run.ride, run.nodes, scale);
      const draw = drawer(run, scale);
      expect(rest).toBeLessThan(run.ride.time);
      expect(cartOf(draw(rest))).toEqual(cartOf(draw(run.ride.time)));
      expect(cartOf(draw(rest - 0.02))).not.toEqual(cartOf(draw(rest)));
    }
  });

  it('is at the throw for a cart left behind on the way', () => {
    const thrown = ofKind('flew-off').filter((run) => cartRun(run.ride, run.nodes, scale).stopT === undefined);
    expect(thrown.length).toBeGreaterThan(0);
    for (const run of thrown) expect(cartRestsAt(run.ride, run.nodes, scale)).toBe(run.ride.time);
  });

  it('is never before it stops moving for a ride that stalls', () => {
    for (const run of ofKind('stalled')) {
      const rest = cartRestsAt(run.ride, run.nodes, scale);
      const draw = drawer(run, scale);
      expect(rest).toBeLessThanOrEqual(run.ride.time);
      expect(cartOf(draw(rest))).toEqual(cartOf(draw(run.ride.time)));
    }
  });

  it('is when the cart comes to the stop, for a ride that stalls on there afterwards', () => {
    const early = ofKind('stalled').filter((run) => cartRestsAt(run.ride, run.nodes, scale) < run.ride.time);
    expect(early.length).toBeGreaterThan(0);
    for (const run of early) {
      const rest = cartRestsAt(run.ride, run.nodes, scale);
      const draw = drawer(run, scale);
      expect(cartOf(draw(rest - 0.02))).not.toEqual(cartOf(draw(rest)));
    }
  });

  it('waits for the landing of a hop that passes the stop', () => {
    const [context] = lastLevelContext(0, false);
    const run = context && prepareRide({ pieces: ['curve-up', 'curve-down', 'bump'] }, context);
    if (!run) throw new Error('no ride');
    const { restT } = cartRun(run.ride, run.nodes, scale);
    expect(run.ride.hops.map(({ landingT }) => landingT)).toContain(restT);
    expect(cartRestsAt(run.ride, run.nodes, scale)).toBe(restT);
  });
});

describe('the end of the track', () => {
  const endFrame = (run: DraftRun, scale: number): ((p: Point) => Point) => {
    const end = run.nodes.at(-1);
    if (!end) throw new Error('no end');
    const [cos, sin] = [Math.cos(end.heading), Math.sin(end.heading)];
    return (p) => ({
      x: ((p.x - end.x) * cos + (p.y - end.y) * sin) * scale,
      y: ((p.y - end.y) * cos - (p.x - end.x) * sin) * scale,
    });
  };
  const leaving = [...ofKind('landed'), ...ofKind('fell').slice(0, 12)];
  // flights with the physics of a slide, which carry the rider over; the mine's steeper ones are swept below
  const overBuffer = [...ofKind('landed', slideRuns), ...ofKind('fell', slideRuns).slice(0, 12)];

  it.each(SCALES)('stops the empty cart, lamp and all, short of the buffer and keeps it there, at %f', (scale) => {
    for (const run of leaving) {
      const draw = drawer(run, scale);
      const { stop, restT } = cartRun(run.ride, run.nodes, scale);
      expect(restT).toBeDefined();
      const along = endFrame(run, scale);
      for (const t of [restT ?? 0, run.ride.time, run.ride.time + 0.5, run.ride.time + 30, Number.POSITIVE_INFINITY]) {
        if (needsRagdoll(run.ride) && !crashOf(run)) continue;
        const pose = cartOf(draw(t));
        expect(pose).toEqual({ x: stop.x, y: stop.y, angle: stop.heading });
      }
      const pose = { x: stop.x, y: stop.y, angle: stop.heading };
      const unit = riderRadius(scale) / scale;
      for (const { x, y, r } of artSpots) {
        const at = along(place(pose, x, y, unit));
        const reach = r * unit * scale;
        const clear = at.x + reach < BUFFER.from || at.y - reach > BUFFER.top;
        expect(clear, `${String(at.x)} ${String(at.y)}`).toBe(true);
      }
    }
  });

  it.each(SCALES)('keeps the torso of a mine rider out of the buffer on the way down, at %f dp a metre', (scale) => {
    const landed = ofKind('landed', runs.slice(slideRuns.length));
    expect(landed.length).toBeGreaterThan(50);
    for (const run of landed) {
      const { buffer, rail } = depths(run, scale);
      // the quickest drops come down before they are past the end, and may brush it by the ink edge of the buffer
      const brush = (run.ride.dismount?.airtime ?? 0) < SHORT_FLIGHT_S ? 1.25 : 0;
      const label = `${String(run.ride.dismount?.airtime)} ${String(run.ride.time)}`;
      expect(buffer, `buffer, ${label}`).toBeLessThanOrEqual(brush);
      expect(rail, `rail, ${label}`).toBeLessThanOrEqual(0);
    }
  });

  it.each(SCALES)('takes the rider of a slide ride over the buffer without touching it, at %f dp a metre', (scale) => {
    for (const run of overBuffer) {
      const draw = drawer(run, scale);
      const along = endFrame(run, scale);
      const { stopT } = cartRun(run.ride, run.nodes, scale);
      const f = riderRadius(scale) / scale;
      for (let t = stopT ?? 0; t < endOf(run); t += 1 / 60) {
        const figure = draw(t);
        if (figure.kind === 'standing') continue;
        // a flight this short brings the rider down before they are past the buffer; they stay above the rail there
        const hasty = (run.ride.dismount?.airtime ?? 0) < SHORT_FLIGHT_S;
        const clear = hasty ? 0 : BUFFER.top - BRUSH_DP;
        for (const name of ['torso', 'leg'] as const) {
          const unit = STANDING_UNIT * f;
          for (const { x, y, r } of partSpots[name]) {
            const at = along(place(figure.parts[name], x, y, unit));
            const reach = r * unit * scale;
            if (at.x + reach < BUFFER.from || at.x - reach > BUFFER.to) continue;
            expect(at.y - reach, `${name} at ${String(t - run.ride.time)}`).toBeGreaterThan(clear);
          }
        }
      }
    }
  });

  it.each(SCALES)('has the rider that far above the rail as the track ends, at %f dp a metre', (scale) => {
    for (const run of ofKind('landed').slice(0, 20)) {
      const { leaveT } = cartRun(run.ride, run.nodes, scale);
      const figure = drawer(run, scale)(leaveT);
      const at = playbackAt(run.ride, undefined, leaveT, run.params.gravity);
      if (at.phase !== 'ride' || figure.kind !== 'seated') throw new Error('not in the air');
      const f = riderRadius(scale) / scale;
      const plain = seatedParts(at.rider, rideMotion(run.ride)(leaveT), scale);
      expect(figure.parts.torso.y - plain.torso.y).toBeCloseTo(EXIT_LIFT * f, 1);
      expect(figure.parts.torso.x).toBeCloseTo(plain.torso.x, 1);
    }
  });

  const trackRun = (pieces: PieceKind[]): DraftRun => {
    const run = lastLevelContext(0, false).flatMap((context) => prepareRide({ pieces }, context) ?? [])[0];
    if (!run) throw new Error('no ride');
    return run;
  };

  it('carries on through a hop that passes the stop and comes to rest there on landing', () => {
    const run = trackRun(['curve-up', 'curve-down', 'bump']);
    const scale = MAX_BUILD_SCALE;
    const { stop, stopT, restT } = cartRun(run.ride, run.nodes, scale);
    if (stopT === undefined || restT === undefined) throw new Error('no stop');
    expect(run.ride.hops.map(({ landingT }) => landingT)).toContain(restT);
    expect(restT - stopT).toBeGreaterThan(0.05);
    const draw = drawer(run, scale);
    const between = cartOf(draw((stopT + restT) / 2));
    expect(Math.hypot(between.x - stop.x, between.y - stop.y) * scale).toBeGreaterThan(1);
    expect(cartOf(draw(restT))).toEqual({ x: stop.x, y: stop.y, angle: stop.heading });
  });

  it('only starts to climb out a rider thrown off just past the stop', () => {
    const run = trackRun(['curve-down', 'curve-down', 'curve-down']);
    const scale = MAX_BUILD_SCALE;
    const { stopT, leaveT } = cartRun(run.ride, run.nodes, scale);
    expect(leaveT - (stopT ?? Number.NaN)).toBeLessThan(0.05);
    const t = leaveT - 1e-6;
    const figure = drawer(run, scale)(t);
    const at = playbackAt(run.ride, undefined, t, run.params.gravity);
    if (at.phase !== 'ride' || figure.kind !== 'seated') throw new Error('not riding');
    const { torso } = aboardParts(at.rider, rideMotion(run.ride)(t), scale);
    // all the way out is 0.3 of a rider radius from sitting in the cart
    const out = Math.hypot(figure.parts.torso.x - torso.x, figure.parts.torso.y - torso.y) / riderRadius(scale);
    expect(out * scale).toBeLessThan(0.15);
  });

  it('keeps the rider in the cart of a ride that stalls, and never takes it past the stop', () => {
    for (const run of ofKind('stalled')) {
      const scale = MAX_BUILD_SCALE;
      const figure = drawer(run, scale)(Number.POSITIVE_INFINITY);
      const pose = cartOf(figure);
      if (figure.kind !== 'seated') throw new Error('not seated');
      expect(figure.parts).toEqual(
        aboardParts({ x: pose.x, y: pose.y, heading: pose.angle }, rideMotion(run.ride)(run.ride.time), scale),
      );
    }
  });

  it('leaves the cart where the rider was thrown off before the end', () => {
    const scale = MAX_BUILD_SCALE;
    const early = ofKind('flew-off')
      .filter((run) => cartRun(run.ride, run.nodes, scale).stopT === undefined)
      .slice(0, 10);
    expect(early.length).toBeGreaterThan(0);
    for (const run of early) {
      const draw = drawer(run, scale);
      const last = run.ride.samples.at(-1);
      expect(cartOf(draw(endOf(run)))).toMatchObject({ x: last?.x, y: last?.y });
      expect(cartOf(draw(run.ride.time))).toEqual(cartOf(draw(endOf(run))));
    }
  });
});

describe('a rider leaving a mine rail slowly', () => {
  // The slow exits of the mine levels that came down through the end of the rail, and how deep the torso may still
  // reach into the buffer and into the rounded end of the rail. The last two touch down so close to the end that the
  // edge of the torso brushes both there, wherever it flew.
  const CLEAR = { buffer: 0, rail: 3 };
  const SLOW = [
    { heading: -25, track: 'curve-up,curve-up,curve-up', ...CLEAR },
    { heading: -20, track: 'bump,curve-up,bump,curve-up,bump,curve-up', ...CLEAR },
    { heading: -20, track: 'bump,straight,curve-up,bump,straight,straight,bump,curve-up,bump,bump,curve-up', ...CLEAR },
    {
      heading: -20,
      track: 'straight,curve-up,straight,curve-up,curve-down,curve-up,straight',
      buffer: 1.25,
      rail: 6.25,
    },
    {
      heading: -20,
      track: 'bump,bump,curve-up,bump,straight,curve-up,straight,straight,curve-up,straight',
      buffer: 1.25,
      rail: 5.25,
    },
  ];
  const mineRun = ({ heading, track }: (typeof SLOW)[number]): DraftRun => {
    const [context] = lastLevelContext(0, true);
    const run =
      context &&
      prepareRide(
        { pieces: track.split(',') as PieceKind[] },
        { ...context, start: { ...context.start, startHeadingDeg: heading } },
      );
    if (run?.ride.dismount?.result !== 'landed') throw new Error(`${track} does not land`);
    return run;
  };

  it.each(SCALES)('comes down in front of the end without passing through it, at %f dp a metre', (scale) => {
    for (const slow of SLOW) {
      const { buffer, rail } = depths(mineRun(slow), scale);
      expect(buffer, `buffer, ${slow.track}`).toBeLessThanOrEqual(slow.buffer);
      expect(rail, `rail, ${slow.track}`).toBeLessThanOrEqual(slow.rail);
    }
  });

  it.each(SCALES)('lands where and when a rider without the move would, at %f dp a metre', (scale) => {
    for (const slow of SLOW) {
      const run = mineRun(slow);
      const figure = drawer(run, scale)(run.ride.time - 1e-9);
      const at = playbackAt(run.ride, undefined, run.ride.time - 1e-9, run.params.gravity);
      if (at.phase !== 'ride' || figure.kind !== 'seated') throw new Error('not in the air');
      expect(figure.parts.torso.x).toBeCloseTo(at.rider.x, 1);
    }
  });
});

describe('the fall of a rider from a cart', () => {
  it('replays in slow motion with the cart standing where it stood', () => {
    const [run] = ofKind('fell');
    if (!run) throw new Error('no fall');
    const crash = crashOf(run);
    if (!crash) throw new Error('no crash');
    const draw = drawer(run, MAX_BUILD_SCALE);
    const live = cartOf(draw(run.ride.time));
    for (const since of [crash.crashEnd + 0.01, crash.crashEnd + 1, crash.crashEnd + 2]) {
      const figure = draw(run.ride.time + since);
      expect(figure.kind).toBe('ragdoll');
      expect(figure.cart).toEqual(live);
    }
  });

  it('starts the fall from the pose held while the ragdoll is being made', () => {
    for (const run of [...ofKind('fell').slice(0, 5), ...ofKind('flew-off').slice(0, 5)]) {
      const scale = MAX_BUILD_SCALE;
      const { ride, nodes } = run;
      const input = { ride, crash: undefined, motion: rideMotion(ride), groundY: groundYOf(nodes) };
      const held = cartFigureAt(input, nodes, playbackAt(ride, undefined, ride.time), ride.time, 0, scale);
      const first = drawer(run, scale)(ride.time);
      if (held.kind !== 'seated' || first.kind !== 'ragdoll') throw new Error('wrong figures');
      expect(Math.abs(first.parts.torso.x - held.parts.torso.x) * scale).toBeLessThan(2);
      expect(Math.abs(first.parts.torso.y - held.parts.torso.y) * scale).toBeLessThan(2);
    }
  });
});

describe('a rider getting clear of the cart', () => {
  // the boards of the cart, in rider radii from where it stands on the rail
  const BOARDS = { back: -0.45, front: 0.46, floor: 0.11, rim: 0.43 };

  it.each(SCALES)('stays behind its front until no longer over it, at %f dp a metre', (scale) => {
    let cleared = 0;
    for (const run of SOME) {
      const draw = drawer(run, scale);
      const f = riderRadius(scale) / scale;
      for (let t = 0; t < endOf(run); t += 1 / 60) {
        const figure = draw(t);
        if (figure.kind === 'standing' || figure.inCart) continue;
        cleared++;
        const pose = cartOf(figure);
        const [cos, sin] = [Math.cos(pose.angle), Math.sin(pose.angle)];
        for (const name of ['torso', 'leg'] as const) {
          for (const { x, y } of partSpots[name]) {
            const at = place(figure.parts[name], x, y, STANDING_UNIT * f);
            const u = ((at.x - pose.x) * cos + (at.y - pose.y) * sin) / f;
            const v = ((at.y - pose.y) * cos - (at.x - pose.x) * sin) / f;
            const over = u > BOARDS.back && u < BOARDS.front && v > BOARDS.floor && v < BOARDS.rim;
            expect(over, `${name} at ${String(t - run.ride.time)}`).toBe(false);
          }
        }
      }
    }
    expect(cleared).toBeGreaterThan(100);
  });

  it('sits behind the front of the cart on the deck and for the whole of a ride that ends sitting', () => {
    const [run] = ofKind('stalled');
    if (!run) throw new Error('no stall');
    const [start] = run.nodes;
    if (!start) throw new Error('no start');
    expect(cartDeckFigure(start, MAX_BUILD_SCALE).inCart).toBe(true);
    expect(drawer(run, MAX_BUILD_SCALE)(Number.POSITIVE_INFINITY).inCart).toBe(true);
  });
});

describe('the cart on the deck of the build screen', () => {
  const phones = [
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
  ];
  const insets = [
    { top: 0, right: 0, bottom: 0, left: 0 },
    { top: 0, right: 44, bottom: 21, left: 44 },
  ];
  const hats = SKINS.filter((skin) => skin.slot === 'head').map((skin) => skin.id);

  it('keeps the cart and the tallest hat on screen and under the top bar on every phone', () => {
    const tracks = [
      ...KINDS.map((kind) => [kind]),
      ...KINDS.map((kind) => Array<PieceKind>(MAX_PIECES).fill(kind)),
      ...randomTracks(60),
    ];
    for (const screen of phones) {
      for (const safe of insets) {
        const layout = hudLayout(screen, safe, KINDS);
        for (const pieces of tracks) {
          const nodes = buildTrack({ ...TRACK_START, pieces });
          const [start] = nodes;
          if (!start) throw new Error('no start');
          for (const head of hats) {
            const look = { head, top: 'tshirt', hair: 'short', hairColor: 'brown' };
            const view = buildView(
              nodes,
              screen,
              worldInsets('build', layout, 24),
              layout.topBar.height,
              deckHeadTop(look),
              aboardParts,
            );
            const figure = cartDeckFigure(start, view.scale);
            if (figure.kind !== 'seated') throw new Error('not seated');
            const f = riderRadius(view.scale) / view.scale;
            const points = [
              ...headOutline(look).map(([x, y, r]) => {
                const at = view.toScreen(place(figure.parts.head, x, y, HEAD_UNIT * f));
                return { x: at.x, y: at.y, r: r * HEAD_UNIT * f * view.scale };
              }),
              ...artSpots.map(({ x, y, r }) => ({
                ...view.toScreen(place(cartOf(figure), x, y, f)),
                r: r * f * view.scale,
              })),
            ];
            const label = `${String(screen.width)} ${String(safe.left)} ${head} ${pieces.join()}`;
            expect(Math.min(...points.map(({ y, r }) => y - r)), label).toBeGreaterThanOrEqual(layout.topBar.height);
            expect(Math.min(...points.map(({ x, r }) => x - r)), label).toBeGreaterThanOrEqual(safe.left);
            expect(Math.max(...points.map(({ x, r }) => x + r)), label).toBeLessThanOrEqual(screen.width - safe.right);
          }
        }
      }
    }
  });
});

describe('a world without a cart', () => {
  it('keeps the rider on the deck and on the ride as before', () => {
    const deck = deckOf(undefined);
    expect(deck).toEqual({ figure: deckFigure, seat: undefined });
    for (const run of SOME.slice(0, 10)) {
      const { ride, nodes } = run;
      const input = { ride, crash: undefined, motion: rideMotion(ride), groundY: groundYOf(nodes) };
      const figure = figureAt(input, playbackAt(ride, undefined, ride.time / 2), ride.time / 2, 0, 30);
      expect(figure).not.toHaveProperty('cart');
    }
  });
});
