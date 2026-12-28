import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  DEFAULT_LOOK,
  DEFAULT_RIDE,
  groundYOf,
  playbackAt,
  rideDraft,
  simulateRagdoll,
  simulateRide,
  TRACK_START,
  type DraftRun,
  type PieceKind,
  type Ragdoll,
  type RideParams,
  type RideResult,
  type RideSample,
  type TrackNode,
  type TrackSpec,
  type Playback,
  type Point,
} from '../../core';
import { SKINS } from '../../content/skins';
import {
  airAt,
  deckFigure,
  DECK_SPRINGS,
  PART_BOUNDS,
  STANDING_UNIT,
  DRAW_ORDER,
  figureAt,
  riderRadius,
  ragdollParts,
  rideMotion,
  seatedParts,
  type Figure,
  type Parts,
  type RideFigure,
} from './riderPose';
import { paintedSpots, type Spot } from '../lookArt/recordingContext';
import { riderArt, RIDER_ART } from '../riderArt';
import { TOWER_OUTLINE_DP } from './tower';
import { TRACK_WIDTH_PX } from './trackStroke';
import {
  buildView,
  cameraFocus,
  easeIntoPlayback,
  INTRO_S,
  MAX_BUILD_SCALE,
  MIN_PLAYBACK_SCALE,
  playbackCamera,
} from './view';

const cameraFocusOf = (playback: Playback): Point => cameraFocus()(playback);

const SCALE = 30;
const FLY_OFF: readonly PieceKind[] = ['curve-down', 'curve-down', 'curve-down', 'curve-down'];
const FELL: readonly PieceKind[] = ['straight', 'straight', 'straight', 'straight', 'curve-down', 'straight'];

const run = (pieces: readonly PieceKind[]): DraftRun => {
  const ride = rideDraft({ pieces });
  if (!ride) throw new Error('empty track');
  return ride;
};

const rideOn = (spec: Partial<TrackSpec>, params: Partial<RideParams> = {}): [TrackNode[], RideResult] => {
  const nodes = buildTrack({ ...TRACK_START, pieces: ['straight', 'straight'], ...spec });
  return [nodes, simulateRide(nodes, { ...DEFAULT_RIDE, ...params })];
};

const startNode = (): TrackNode => {
  const [start] = buildTrack({ ...TRACK_START, pieces: [] });
  if (!start) throw new Error('no start node');
  return start;
};

const landedRide = (): RideResult => rideOn({ pieces: ['straight'] })[1];

const hopRide = (): RideResult => {
  const kinds: readonly PieceKind[] = ['straight', 'curve-down', 'curve-up', 'bump'];
  const tracks = kinds.flatMap((a) =>
    kinds.flatMap((b) => kinds.map((c): PieceKind[] => ['curve-down', 'straight', a, b, c, 'straight'])),
  );
  const found = tracks.map((pieces) => run(pieces).ride).find((ride) => ride.hops.length > 0);
  if (!found) throw new Error('no track with a hop');
  return found;
};

const crashOf = (nodes: readonly TrackNode[], ride: RideResult): Ragdoll => {
  const crash = simulateRagdoll(nodes, ride);
  if (!crash) throw new Error('no crash');
  return crash;
};

// far below any track, so that a test which is not about the ground sees the pose as it is
const NO_GROUND = -1000;

const figureOf = (ride: RideResult, crash?: Ragdoll, groundY = NO_GROUND): RideFigure => ({
  ride,
  crash,
  motion: rideMotion(ride),
  groundY,
});

const drawn = (input: RideFigure, elapsed: number, held = 0): Figure =>
  figureAt(input, playbackAt(input.ride, input.crash, elapsed), elapsed, held, SCALE);

const partsOf = (figure: Figure): Parts => {
  if (figure.kind === 'standing') throw new Error('standing figure');
  return figure.parts;
};

const largestJump = (a: Parts, b: Parts): number =>
  Math.max(...DRAW_ORDER.map((n) => Math.hypot(a[n].x - b[n].x, a[n].y - b[n].y)));

describe('riderRadius', () => {
  it('draws the rider 1.6 times the world scale, never under 42 dp per metre', () => {
    expect([riderRadius(48), riderRadius(10)]).toEqual([48 * 1.6, 42]);
  });
});

describe('rideMotion', () => {
  it('starts in the deck pose, so the ride begins without a jump', () => {
    expect(rideMotion(run(FELL).ride)(0)).toEqual(DECK_SPRINGS);
  });

  it('gives the same pose for the same ride, in any sampling order', () => {
    const { ride } = run(FELL);
    const first = rideMotion(ride);
    const second = rideMotion(ride);
    const times = [0.1, 0.5, 1.2, ride.time];
    const forwards = times.map(first);
    expect([...times].reverse().map(second).reverse()).toEqual(forwards);
  });

  it('leans back more as the speed grows', () => {
    const [, ride] = rideOn({ pieces: ['straight', 'straight', 'straight', 'straight', 'straight', 'straight'] });
    const motion = rideMotion(ride);
    const early = motion(0.4);
    const late = motion(ride.time - (ride.dismount?.result === 'landed' ? ride.dismount.airtime : 0) - 0.05);
    expect(late.torso).toBeGreaterThan(early.torso + 0.1);
  });

  it('balances the torso against the way the track bends', () => {
    const [, ride] = rideOn({ pieces: ['straight', 'straight', 'straight'] });
    const bent = (rate: number): RideResult => ({
      ...ride,
      samples: ride.samples.map((s) => ({ ...s, heading: s.heading + rate * s.t })),
    });
    const torso = (rate: number): number => rideMotion(bent(rate))(0.8).torso;
    expect(torso(1)).toBeLessThan(torso(0) - 0.05);
    expect(torso(-1)).toBeGreaterThan(torso(0) + 0.05);
  });

  it('throws the arms out and up in the air', () => {
    const ride = landedRide();
    expect(ride.dismount?.result).toBe('landed');
    const end = rideMotion(ride)(ride.time);
    expect(end.arm).toBeGreaterThan(1.5);
    expect(end.arm2).toBeLessThan(-0.9);
  });

  it('dips forward briefly on landing from a hop', () => {
    const ride = hopRide();
    const motion = rideMotion(ride);
    const landing = ride.hops[0]?.landingT ?? 0;
    expect(motion(landing + 0.1).torso).toBeLessThan(motion(landing).torso - 0.05);
  });
});

describe('airAt', () => {
  it('is true during a hop', () => {
    const ride = hopRide();
    const { takeoffT, landingT } = ride.hops[0] ?? { takeoffT: 0, landingT: 0 };
    expect(airAt(ride, (takeoffT + landingT) / 2)).toBe(true);
    expect(airAt(ride, takeoffT / 2)).toBe(false);
  });

  it('is true during the landed dismount flight', () => {
    const ride = landedRide();
    const trackEnd = ride.time - (ride.dismount?.airtime ?? 0);
    expect([airAt(ride, trackEnd - 0.05), airAt(ride, trackEnd + 0.05)]).toEqual([false, true]);
  });

  it('is true while a crash waits for the ragdoll, and not for a rider who stopped on the track', () => {
    const { ride } = run(FLY_OFF);
    const [, stalled] = rideOn({ startHeadingDeg: 0 });
    expect(airAt(ride, ride.time)).toBe(true);
    expect(stalled.outcome).toBe('stalled');
    expect(airAt(stalled, stalled.time + 1)).toBe(false);
  });
});

describe('figureAt', () => {
  it('keeps the head level everywhere but in the ragdoll', () => {
    const [, ride] = rideOn({ pieces: ['curve-down', 'curve-up'] });
    const input = figureOf(ride);
    const angles = [0, ride.time / 3, ride.time / 2].map((t) => partsOf(drawn(input, t)).head.angle);
    expect(angles).toEqual([0, 0, 0]);
    expect(partsOf(deckFigure(startNode(), SCALE)).head.angle).toBe(0);
  });

  it('sits upright on the deck at the track start', () => {
    const start = startNode();
    const figure = deckFigure(start, SCALE);
    const parts = partsOf(figure);
    expect(figure.kind).toBe('seated');
    expect(parts.torso.angle).toBeCloseTo(0, 1);
    expect(parts.head.y).toBeGreaterThan(start.y);
    expect(parts).toEqual(seatedParts(start, DECK_SPRINGS, SCALE));
  });

  it('stands on the ground after a landing', () => {
    const [nodes, ride] = rideOn({ pieces: ['straight'] });
    const figure = drawn(figureOf(ride), ride.time + 0.1);
    expect(figure).toEqual({ kind: 'standing', at: ride.samples.at(-1) });
    expect(ride.samples.at(-1)?.y).toBeCloseTo(groundYOf(nodes), 1);
  });

  it.each([
    ['stalled', rideOn({ startHeadingDeg: 0 })[1]],
    ['timeout', rideOn({}, { maxTime: 0.3 })[1]],
  ])('leaves a %s rider seated at the last sample', (outcome, ride) => {
    expect(ride.outcome).toBe(outcome);
    const input = figureOf(ride);
    const last = ride.samples.at(-1);
    if (!last) throw new Error('no samples');
    for (const elapsed of [ride.time + 0.1, Number.POSITIVE_INFINITY]) {
      expect(drawn(input, elapsed)).toEqual({
        kind: 'seated',
        parts: seatedParts(last, input.motion(ride.time), SCALE),
      });
    }
  });

  it.each([
    ['a fly-off', FLY_OFF, 'flew-off'],
    ['a fast dismount that fell', FELL, 'finished'],
  ] as const)('turns %s into a ragdoll with no jump at the handover', (_, pieces, outcome) => {
    const { nodes, ride } = run(pieces);
    expect(ride.outcome).toBe(outcome);
    const crash = crashOf(nodes, ride);
    const input = figureOf(ride, crash);
    const before = partsOf(drawn(figureOf(ride), ride.time));
    const first = drawn(input, ride.time);
    expect(first.kind).toBe('ragdoll');
    expect(largestJump(partsOf(first), before)).toBeLessThan(1e-9);
    DRAW_ORDER.forEach((n) => {
      expect(Math.cos(partsOf(first)[n].angle - before[n].angle)).toBeCloseTo(1, 9);
    });
  });

  it.each([
    ['a fly-off', FLY_OFF],
    ['a fast dismount that fell', FELL],
  ])('moves no part faster than %s flies across the handover', (_, pieces) => {
    const { nodes, ride } = run(pieces);
    const input = figureOf(ride, crashOf(nodes, ride));
    const step = 1 / 60;
    const speed = Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y);
    const jump = largestJump(partsOf(drawn(input, ride.time - step)), partsOf(drawn(input, ride.time + step)));
    expect(jump).toBeLessThan(speed * step * 2 + 0.15);
  });

  it('has about a tenth of the handover offset left after 0.25 s', () => {
    const { nodes, ride } = run(FELL);
    const crash = crashOf(nodes, ride);
    const last = ride.samples.at(-1);
    const frame = crash.frames.find(({ t }) => t >= 0.25);
    if (!last || !frame) throw new Error('crash too short');
    const from = seatedParts(last, rideMotion(ride)(ride.time), SCALE);
    const offsetAt = (t: number): number =>
      largestJump(
        ragdollParts(crash, frame.pose, t, from, SCALE),
        ragdollParts(crash, frame.pose, Number.POSITIVE_INFINITY, from, SCALE),
      );
    expect(offsetAt(0)).toBeGreaterThan(0.1);
    expect(offsetAt(0.25) / offsetAt(0)).toBeLessThan(0.11);
  });

  it('keeps blending while the ragdoll plays, from the crash time of the drawn frame', () => {
    const { nodes, ride } = run(FELL);
    const crash = crashOf(nodes, ride);
    const last = ride.samples.at(-1);
    if (!last) throw new Error('no samples');
    const input = figureOf(ride, crash);
    const elapsed = ride.time + 0.1;
    const playback = playbackAt(ride, crash, elapsed);
    if (!('pose' in playback) || !playback.pose) throw new Error('no crash pose');
    const { pose } = playback;
    const frame = crash.frames.find((f) => f.pose === pose);
    const from = seatedParts(last, input.motion(ride.time), SCALE);
    expect(frame?.t).toBeGreaterThan(0);
    expect(partsOf(drawn(input, elapsed))).toEqual(ragdollParts(crash, pose, frame?.t ?? 0, from, SCALE));
    expect(partsOf(drawn(input, elapsed))).not.toEqual(
      ragdollParts(crash, pose, Number.POSITIVE_INFINITY, from, SCALE),
    );
  });

  it('has no jump when the ragdoll arrives after the rider has been held', () => {
    const { nodes, ride } = run(FLY_OFF);
    const held = 0.3;
    const before = partsOf(drawn(figureOf(ride), ride.time, held));
    const first = partsOf(drawn(figureOf(ride, crashOf(nodes, ride)), ride.time, held));
    expect(largestJump(first, before)).toBeLessThan(1e-9);
  });

  it('spreads the ragdoll parts around the torso to fit the drawn size', () => {
    const { nodes, ride } = run(FLY_OFF);
    const crash = crashOf(nodes, ride);
    const pose = crash.frames.at(-1)?.pose;
    if (!pose) throw new Error('no frames');
    const from = seatedParts(startNode(), DECK_SPRINGS, SCALE);
    const parts = ragdollParts(crash, pose, Number.POSITIVE_INFINITY, from, SCALE);
    const f = riderRadius(SCALE) / SCALE;
    for (const name of ['head', 'arm', 'leg'] as const) {
      expect(parts[name].x - parts.torso.x).toBeCloseTo((pose[name].x - pose.torso.x) * f, 9);
      expect(parts[name].y - parts.torso.y).toBeCloseTo((pose[name].y - pose.torso.y) * f, 9);
    }
  });

  it('lifts a sunken ragdoll until its lowest outline rests on the ground', () => {
    const flat = { x: 0, y: 0, angle: Math.PI / 2 };
    const pose = { torso: flat, head: flat, arm: flat, leg: flat };
    const from = seatedParts(startNode(), DECK_SPRINGS, SCALE);
    const parts = ragdollParts({ frames: [{ t: 0, pose }], groundY: 5 }, pose, Number.POSITIVE_INFINITY, from, SCALE);
    const f = riderRadius(SCALE) / SCALE;
    expect(parts.head.y - 0.185 * f).toBeCloseTo(5, 9);
  });

  it('tilts the ragdoll head relative to the first crash frame', () => {
    const { nodes, ride } = run(FLY_OFF);
    const crash = crashOf(nodes, ride);
    const settled = partsOf(drawn(figureOf(ride, crash), Number.POSITIVE_INFINITY));
    const tilt = (crash.frames.at(-1)?.pose.head.angle ?? 0) - (crash.frames[0]?.pose.head.angle ?? 0);
    expect(Math.abs(tilt)).toBeGreaterThan(0.1);
    expect(settled.head.angle).toBeCloseTo(tilt, 9);
  });

  it('never draws the ragdoll under the ground', () => {
    const { nodes, ride } = run(FLY_OFF);
    const crash = crashOf(nodes, ride);
    const settled = partsOf(drawn(figureOf(ride, crash), Number.POSITIVE_INFINITY));
    const f = riderRadius(SCALE) / SCALE;
    expect(settled.head.y - 0.185 * f).toBeGreaterThanOrEqual(crash.groundY - 1e-9);
    expect(Math.min(...DRAW_ORDER.map((n) => settled[n].y))).toBeGreaterThan(crash.groundY);
  });

  it('holds the last pose of the ride while the ragdoll is not ready', () => {
    const { ride } = run(FLY_OFF);
    const input = figureOf(ride);
    const last = ride.samples.at(-1);
    if (!last) throw new Error('no samples');
    expect(drawn(input, ride.time, 0.2)).toEqual({
      kind: 'seated',
      parts: seatedParts(last, input.motion(ride.time + 0.2), SCALE),
    });
    expect(input.motion(ride.time + 0.2).arm).toBeGreaterThan(input.motion(ride.time).arm);
  });
});

const HAND = 56 * STANDING_UNIT;
// outlined radii, in rider radii
const HEAD_REACH = 0.197;
const HAND_REACH = 24.5 * STANDING_UNIT;
const f = (scale: number): number => riderRadius(scale) / scale;

const handOf = ({ x, y, angle }: Parts['arm'], scale: number): { x: number; y: number } => ({
  x: x + Math.sin(angle) * HAND * f(scale),
  y: y - Math.cos(angle) * HAND * f(scale),
});

describe('the far hand in the air', () => {
  it('stays clear of the head all through the wave', () => {
    const { ride } = run(FELL);
    const airborne: RideResult = {
      ...ride,
      hops: [{ takeoffT: 0, landingT: ride.time + 10, airtime: ride.time + 10 }],
    };
    const motion = rideMotion(airborne);
    for (let t = 0.5; t < airborne.time + 2; t += 1 / 120) {
      const parts = seatedParts(startNode(), motion(t), SCALE);
      const hand = handOf(parts.arm2, SCALE);
      const gap = Math.hypot(hand.x - parts.head.x, hand.y - parts.head.y) / f(SCALE);
      expect(gap, `at ${String(t)}`).toBeGreaterThan(HEAD_REACH + HAND_REACH);
    }
  });
});

interface Simulated {
  readonly kind: 'landed' | 'fell' | 'flew-off';
  readonly nodes: readonly TrackNode[];
  readonly ride: RideResult;
}

const simulated = (): readonly Simulated[] => {
  const kinds: readonly PieceKind[] = ['straight', 'curve-down', 'curve-up', 'bump'];
  const short = kinds.flatMap((a) => [[a], ...kinds.map((b) => [a, b])]);
  const long = kinds.flatMap((a) =>
    kinds.flatMap((b) => kinds.map((c): PieceKind[] => ['curve-down', 'straight', a, b, c, 'straight'])),
  );
  const found: Record<Simulated['kind'], Simulated[]> = { landed: [], fell: [], 'flew-off': [] };
  for (const pieces of [...short, ...long, FELL, FLY_OFF]) {
    const { nodes, ride } = run(pieces);
    const kind = ride.outcome === 'flew-off' ? 'flew-off' : ride.dismount?.result;
    // ragdolls are slow to simulate, so a handful of each crashing kind is enough
    if (kind && (kind === 'landed' || found[kind].length < 8)) found[kind].push({ kind, nodes, ride });
  }
  return Object.values(found).flat();
};

const PARTS = DRAW_ORDER.filter((name) => name !== 'head');

/** How high the lowest painted spot of the body is, from the drawings themselves. */
const lowestOf = (): ((parts: Parts, scale: number) => number) => {
  const spots = new Map(PARTS.map((name) => [name, paintedSpots(RIDER_ART[name].paint)] as const));
  const height = ({ x, y, r }: Spot, angle: number): number =>
    (x * Math.sin(angle) - y * Math.cos(angle) - r) * STANDING_UNIT;
  return (parts, scale) =>
    Math.min(
      ...PARTS.flatMap((name) =>
        (spots.get(name) ?? []).map((spot) => parts[name].y + height(spot, parts[name].angle) * f(scale)),
      ),
    );
};

/** The lift the game's bounds ask for: how far the lowest corner of any turned part box is under the ground. */
const boxNeed = (parts: Parts, groundY: number, scale: number): number => {
  const corners = DRAW_ORDER.flatMap((name) => {
    if (name === 'head') return [parts.head.y - 0.185 * f(scale)];
    const { left, top, right, bottom } = PART_BOUNDS[name];
    const { y, angle } = parts[name];
    return [left, right].flatMap((ax) =>
      [top, bottom].map((ay) => y + (ax * Math.sin(angle) - ay * Math.cos(angle)) * STANDING_UNIT * f(scale)),
    );
  });
  return Math.max(0, groundY - Math.min(...corners));
};

describe('the ground under the rider', () => {
  const rides = simulated();
  const scales = [10, SCALE, 80];
  const STEP = 1 / 60;

  it('is tried on rides that land, fall and fly off', () => {
    expect(new Set(rides.map((r) => r.kind))).toEqual(new Set(['landed', 'fell', 'flew-off']));
  });

  it('knows that the leg reaches further towards its toes', () => {
    expect(PART_BOUNDS.leg.right * STANDING_UNIT).toBeCloseTo(0.157, 3);
    expect(-PART_BOUNDS.leg.left * STANDING_UNIT).toBeCloseTo(0.087, 3);
  });

  it('never has a shoe or any other part under it, at any leg angle', () => {
    const lowest = lowestOf();
    const flat = { x: 0, y: 0 };
    for (let angle = -Math.PI; angle <= Math.PI; angle += Math.PI / 36) {
      const pose = { ...flat, angle };
      const simulatedPose = { torso: pose, head: pose, arm: pose, leg: pose };
      const from = seatedParts(startNode(), DECK_SPRINGS, SCALE);
      const crash = { frames: [{ t: 0, pose: simulatedPose }], groundY: 5 };
      const parts = ragdollParts(crash, simulatedPose, Number.POSITIVE_INFINITY, from, SCALE);
      expect(lowest(parts, SCALE), `at ${String(angle)}`).toBeGreaterThanOrEqual(5 - 1e-9);
    }
  });

  it('has nothing under it at any moment of any ride, waiting for the ragdoll included', () => {
    const lowest = lowestOf();
    for (const { kind, nodes, ride } of rides) {
      const groundY = groundYOf(nodes);
      const crash = kind === 'landed' ? undefined : crashOf(nodes, ride);
      const withCrash = figureOf(ride, crash, groundY);
      const waiting = figureOf(ride, undefined, groundY);
      for (const scale of scales) {
        const at = (input: RideFigure, elapsed: number, held = 0): void => {
          const figure = figureAt(input, playbackAt(ride, input.crash, elapsed), elapsed, held, scale);
          if (figure.kind === 'standing') return;
          expect(lowest(figure.parts, scale), `${kind} at ${String(elapsed)}`).toBeGreaterThanOrEqual(groundY - 1e-9);
        };
        for (let t = 0; t < ride.time + (crash?.crashEnd ?? 0.5) + 0.5; t += STEP) at(withCrash, t);
        for (let held = 0; held < 1; held += STEP) at(waiting, ride.time, held);
      }
    }
  });

  it('has both hops and plain slides among the landings tried', () => {
    const hops = rides.filter((r) => r.kind === 'landed').map((r) => r.ride.hops.length > 0);
    expect(new Set(hops)).toEqual(new Set([true, false]));
  });

  it('lifts a falling or flying rider no faster than the ground asks for', () => {
    for (const { kind, nodes, ride } of rides.filter((r) => r.kind !== 'landed')) {
      const groundY = groundYOf(nodes);
      const input = figureOf(ride, undefined, groundY);
      for (const scale of scales) {
        const at = (t: number): { lift: number; need: number } => {
          const playback = playbackAt(ride, undefined, t);
          if (playback.phase !== 'ride') throw new Error('past the ride');
          const free = seatedParts(playback.rider, input.motion(t), scale);
          const parts = partsOf(figureAt(input, playback, t, 0, scale));
          return { lift: parts.torso.y - free.torso.y, need: boxNeed(free, groundY, scale) };
        };
        let before = at(0);
        for (let t = STEP; t < ride.time; t += STEP) {
          const now = at(t);
          expect(Math.abs(now.lift - before.lift), `${kind} at ${String(t)}`).toBeLessThanOrEqual(
            Math.abs(now.need - before.need) + 1e-9,
          );
          before = now;
        }
      }
    }
  });

  it('moves no part faster than a fallen or flown rider flies across the handover', () => {
    for (const { kind, nodes, ride } of rides.filter((r) => r.kind !== 'landed')) {
      const input = figureOf(ride, crashOf(nodes, ride), groundYOf(nodes));
      const speed = Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y);
      for (const scale of scales) {
        const at = (t: number): Parts => partsOf(figureAt(input, playbackAt(ride, input.crash, t), t, 0, scale));
        for (let t = ride.time - STEP; t < ride.time + STEP / 2; t += STEP) {
          expect(largestJump(at(t), at(t + STEP)), `${kind} at ${String(scale)}`).toBeLessThan(speed * STEP * 2 + 0.15);
        }
      }
    }
  });

  it('hands a fallen or flown rider to the ragdoll in the pose last shown', () => {
    for (const { kind, nodes, ride } of rides.filter((r) => r.kind !== 'landed')) {
      const groundY = groundYOf(nodes);
      const waiting = figureOf(ride, undefined, groundY);
      const crashed = figureOf(ride, crashOf(nodes, ride), groundY);
      for (const scale of scales) {
        const shown = partsOf(figureAt(waiting, playbackAt(ride, undefined, ride.time), ride.time, 0.3, scale));
        const first = partsOf(figureAt(crashed, playbackAt(ride, crashed.crash, ride.time), ride.time, 0.3, scale));
        expect(largestJump(first, shown), kind).toBeLessThan(1e-9);
      }
    }
  });
});

describe('the hands beside the slide', () => {
  it('stay wholly above the near wall while the rider slides', () => {
    const scale = MIN_PLAYBACK_SCALE;
    const handRadius = 24.5 * STANDING_UNIT * riderRadius(scale);
    for (const { ride } of simulated()) {
      const input = figureOf(ride);
      for (let t = 0; t < ride.time; t += 1 / 60) {
        const playback = playbackAt(ride, undefined, t);
        // the jolt of landing from a hop swings the arms low for a moment
        const jolted = ride.hops.some(({ landingT }) => t >= landingT && t < landingT + 0.3);
        if (playback.phase !== 'ride' || airAt(ride, t) || jolted) continue;
        const parts = partsOf(figureAt(input, playback, t, 0, scale));
        const { x, y, heading } = playback.rider;
        for (const arm of [parts.arm, parts.arm2]) {
          const hand = handOf(arm, scale);
          const above = (hand.y - y) * Math.cos(heading) - (hand.x - x) * Math.sin(heading);
          // the wall's ink edge rises its outline above the track line
          expect(above * scale - handRadius, `at ${String(t)}`).toBeGreaterThan(TOWER_OUTLINE_DP);
        }
      }
    }
  });
});

const FRAME = 1 / 60;
// the ends of the playback camera's range, once its intro from the build view is over
const PLAYBACK_SCALES = [MIN_PLAYBACK_SCALE, MAX_BUILD_SCALE];

const seatedAt = (input: RideFigure, t: number, scale: number): { drawn: Parts; free: Parts; air: boolean } => {
  const playback = playbackAt(input.ride, undefined, t);
  if (playback.phase !== 'ride') throw new Error('past the ride');
  return {
    drawn: partsOf(figureAt(input, playback, t, 0, scale)),
    free: seatedParts(playback.rider, input.motion(t), scale),
    air: airAt(input.ride, t),
  };
};

describe('the lift during playback', () => {
  const rides = simulated();

  it('never raises a rider during the intro, which eases from the view the track was built in', () => {
    const screen = { width: 640, height: 360 };
    const insets = { top: 80, right: 24, bottom: 24, left: 24 };
    for (const { nodes, ride } of rides) {
      const [start] = nodes;
      if (!start) throw new Error('no start node');
      const from = buildView(nodes, screen, insets);
      const camera = playbackCamera();
      const input = figureOf(ride, undefined, groundYOf(nodes));
      for (let t = 0; t < Math.min(INTRO_S, ride.time); t += FRAME) {
        const playback = playbackAt(ride, undefined, t);
        const followed = camera({ nodes, ride, crash: undefined }, screen, insets, cameraFocusOf(playback), t);
        const { scale } = easeIntoPlayback(from, followed, start, t);
        const { drawn: shown, free } = seatedAt(input, t, scale);
        expect(shown, `at ${String(t)}`).toEqual(free);
      }
    }
  });

  it('never raises a rider who is still on the track', () => {
    for (const { nodes, ride } of rides) {
      const input = figureOf(ride, undefined, groundYOf(nodes));
      for (const scale of PLAYBACK_SCALES) {
        for (let t = 0; t < ride.time; t += FRAME) {
          const { drawn: shown, free, air } = seatedAt(input, t, scale);
          if (!air) expect(shown, `at ${String(t)}`).toEqual(free);
        }
      }
    }
  });

  it('never raises a rider who falls or flies off, in the flight or in the held wait', () => {
    for (const { nodes, ride } of rides.filter((r) => r.kind !== 'landed')) {
      const input = figureOf(ride, undefined, groundYOf(nodes));
      const scale = MIN_PLAYBACK_SCALE;
      for (let t = 0; t < ride.time; t += FRAME) {
        const { drawn: shown, free } = seatedAt(input, t, scale);
        expect(shown, `at ${String(t)}`).toEqual(free);
      }
      const last = ride.samples.at(-1);
      if (!last) throw new Error('no samples');
      for (let held = 0; held < 1; held += FRAME) {
        const shown = partsOf(figureAt(input, playbackAt(ride, undefined, ride.time), ride.time, held, scale));
        expect(shown).toEqual(seatedParts(last, input.motion(ride.time + held), scale));
      }
    }
  });

  it('grows by no more than 6 dp a frame and never bounces a landing rider up by more than 3 dp', () => {
    // without the rise ahead, this one snaps up by 8 dp as it touches down
    const snapping = run(['straight', 'curve-down', 'straight', 'straight']);
    for (const { nodes, ride } of [snapping, ...rides.filter((r) => r.kind === 'landed')]) {
      const input = figureOf(ride, undefined, groundYOf(nodes));
      for (const scale of PLAYBACK_SCALES) {
        let before: { lift: number; y: number } | undefined;
        for (let t = ride.time - (ride.dismount?.airtime ?? 0); t < ride.time; t += FRAME) {
          const { drawn: shown, free } = seatedAt(input, t, scale);
          const now = { lift: (shown.torso.y - free.torso.y) * scale, y: shown.torso.y };
          if (before) {
            expect(Math.abs(now.lift - before.lift), `at ${String(t)}`).toBeLessThan(6);
            expect((now.y - before.y) * scale, `at ${String(t)}`).toBeLessThan(3);
          }
          before = now;
        }
      }
    }
  });
});

describe('the shoes on the slide', () => {
  const sole = paintedSpots(RIDER_ART.leg.paint).filter(({ y }) => y > 40);

  const heightAbove = (nodes: readonly TrackNode[], x: number, y: number): number => {
    const i = nodes.findIndex((n) => n.x >= x);
    const [a, b] = [nodes[i - 1], nodes[i]];
    if (!a || !b) return Number.POSITIVE_INFINITY;
    const slope = (b.y - a.y) / (b.x - a.x);
    return (y - a.y - slope * (x - a.x)) * Math.cos(Math.atan(slope));
  };

  it('never dip below the near wall that covers the seat', () => {
    for (const { nodes, ride } of simulated()) {
      const input = figureOf(ride, undefined, groundYOf(nodes));
      for (const scale of PLAYBACK_SCALES) {
        for (let t = 0; t < ride.time; t += FRAME) {
          const { drawn: shown, air } = seatedAt(input, t, scale);
          if (air) continue;
          const { x, y, angle } = shown.leg;
          const unit = STANDING_UNIT * f(scale);
          for (const spot of sole) {
            const height = heightAbove(
              nodes,
              x + (spot.x * Math.cos(angle) + spot.y * Math.sin(angle)) * unit,
              y + (spot.x * Math.sin(angle) - spot.y * Math.cos(angle)) * unit,
            );
            expect((height - spot.r * unit) * scale, `at ${String(t)}`).toBeGreaterThan(
              -(TRACK_WIDTH_PX + TOWER_OUTLINE_DP),
            );
          }
        }
      }
    }
  });
});

describe('the far hand and the hats', () => {
  const hats = SKINS.filter((skin) => skin.slot === 'head').map((skin) => skin.id);
  // the arms still swing over from the seated pose this long after leaving the slide
  const SWING = 0.1;
  const poses = (): { x: number; y: number }[] => {
    const found: { x: number; y: number }[] = [];
    for (const { ride } of simulated().filter((r) => r.kind === 'landed')) {
      const motion = rideMotion(ride);
      const flights = [
        ...ride.hops.map((h) => [h.takeoffT, h.landingT] as const),
        [ride.time - (ride.dismount?.airtime ?? 0), ride.time] as const,
      ];
      for (const [from, to] of flights) {
        for (let t = from + SWING; t < to; t += FRAME) {
          const parts = seatedParts(startNode(), motion(t), SCALE);
          const hand = handOf(parts.arm2, SCALE);
          // head-local, in the units of the head art, y down
          const unit = RIDER_ART.head.unit * f(SCALE);
          found.push({ x: (hand.x - parts.head.x) / unit, y: (parts.head.y - hand.y) / unit });
        }
      }
    }
    return found;
  };

  it.each(hats)('stays clear of the head and of %s in every flight', (head) => {
    const art = riderArt({ ...DEFAULT_LOOK, head, hair: 'bald' }).head;
    const spots = paintedSpots(art.paint);
    const radius = HAND_REACH / art.unit;
    const all = poses();
    expect(all.length).toBeGreaterThan(0);
    const gaps = all.map((p) =>
      Math.min(Math.hypot(p.x, p.y) - 100, ...spots.map((s) => Math.hypot(p.x - s.x, p.y - s.y) - s.r)),
    );
    expect(Math.min(...gaps)).toBeGreaterThan(radius);
  });
});

describe('the hands behind the near wall', () => {
  it('never dip behind it for longer than 0.1 s at a time', () => {
    const scale = MIN_PLAYBACK_SCALE;
    const handRadius = HAND_REACH * riderRadius(scale);
    let longest = 0;
    for (const { ride } of simulated()) {
      const input = figureOf(ride);
      const run = { arm: 0, arm2: 0 };
      for (let t = 0; t < ride.time; t += FRAME) {
        const playback = playbackAt(ride, undefined, t);
        if (playback.phase !== 'ride') continue;
        const parts = partsOf(figureAt(input, playback, t, 0, scale));
        const { x, y, heading } = playback.rider;
        for (const name of ['arm', 'arm2'] as const) {
          const hand = handOf(parts[name], scale);
          const above = (hand.y - y) * Math.cos(heading) - (hand.x - x) * Math.sin(heading);
          const behind = !airAt(ride, t) && above * scale - handRadius < TOWER_OUTLINE_DP;
          run[name] = behind ? run[name] + 1 : 0;
          longest = Math.max(longest, run[name]);
        }
      }
    }
    expect(longest * FRAME).toBeLessThanOrEqual(0.1 + 1e-9);
  });
});

describe('the change to the standing figure', () => {
  const landings = simulated().filter((r) => r.kind === 'landed');
  const shortest = landings.reduce((a, b) =>
    (a.ride.dismount?.airtime ?? 0) < (b.ride.dismount?.airtime ?? 0) ? a : b,
  );
  const scales = [MIN_PLAYBACK_SCALE, MAX_BUILD_SCALE];
  // where the standing art has the middle of its body and its head, above its feet
  const BODY_MIDDLE = (352 - (96 + 246) / 2) * STANDING_UNIT;
  const HEAD_MIDDLE = 352 * STANDING_UNIT;
  // the last frame may come anywhere within a sixtieth before touchdown
  const PHASES = [0.05, 0.25, 0.5, 0.75, 1].map((share) => share * FRAME);

  interface Flight {
    readonly last: RideSample;
    readonly airtime: number;
    readonly groundY: number;
    readonly input: RideFigure;
    readonly start: number;
  }
  const flightOf = ({ nodes, ride }: Simulated): Flight => {
    const last = ride.samples.at(-1);
    if (!last) throw new Error('no samples');
    const airtime = ride.dismount?.airtime ?? 0;
    return {
      last,
      airtime,
      groundY: groundYOf(nodes),
      input: figureOf(ride, undefined, groundYOf(nodes)),
      start: ride.time - airtime,
    };
  };

  it('is tried on a flight shorter than the rise and on longer ones', () => {
    const airtimes = landings.map((r) => r.ride.dismount?.airtime ?? 0);
    expect(Math.min(...airtimes)).toBeLessThan(0.2);
    expect(Math.max(...airtimes)).toBeGreaterThan(0.25);
    expect(shortest.ride.dismount?.airtime).toBe(Math.min(...airtimes));
  });

  it('moves the torso by 3 dp at most and never drops the head', () => {
    for (const landing of landings) {
      const { input, groundY, last } = flightOf(landing);
      for (const scale of scales) {
        for (const before of PHASES) {
          const t = landing.ride.time - before;
          const { drawn: shown } = seatedAt(input, t, scale);
          const playback = playbackAt(landing.ride, undefined, t);
          if (playback.phase !== 'ride') throw new Error('past the ride');
          expect(Math.abs(shown.torso.y - groundY - BODY_MIDDLE * f(scale)) * scale).toBeLessThanOrEqual(3);
          // across, the flight still has to cover the last stretch
          expect(Math.abs(shown.torso.x - playback.rider.x) * scale).toBeLessThanOrEqual(3);
          expect((groundY + HEAD_MIDDLE * f(scale) - shown.head.y) * scale).toBeGreaterThanOrEqual(0);
        }
        expect(last.y).toBeCloseTo(groundY, 9);
      }
    }
  });

  it('has the shoes on the ground in the last seated frame', () => {
    const lowest = lowestOf();
    for (const landing of landings) {
      const { input, groundY } = flightOf(landing);
      for (const scale of scales) {
        for (const before of PHASES) {
          const { drawn: shown } = seatedAt(input, landing.ride.time - before, scale);
          expect(Math.abs(lowest(shown, scale) - groundY) * scale).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('keeps everything above the ground all through the flight, at any frame timing', () => {
    const lowest = lowestOf();
    for (const landing of landings) {
      const { input, groundY, start } = flightOf(landing);
      for (const scale of scales) {
        for (let t = start; t < landing.ride.time; t += FRAME / 5) {
          const { drawn: shown } = seatedAt(input, t, scale);
          expect(lowest(shown, scale), `at ${String(t)}`).toBeGreaterThanOrEqual(groundY - 1e-9);
        }
      }
    }
  });

  it('swings the legs and lifts the rider a little at a time', () => {
    for (const landing of landings) {
      const { input, start } = flightOf(landing);
      for (const scale of scales) {
        let before = seatedAt(input, start - FRAME, scale);
        for (let t = start; t < landing.ride.time; t += FRAME) {
          const now = seatedAt(input, t, scale);
          const lift = (p: typeof now): number => (p.drawn.torso.y - p.free.torso.y) * scale;
          expect(Math.abs(now.drawn.leg.angle - before.drawn.leg.angle), `at ${String(t)}`).toBeLessThan(0.2);
          expect(Math.abs(lift(now) - lift(before)), `at ${String(t)}`).toBeLessThan(6);
          before = now;
        }
      }
    }
  });
});
