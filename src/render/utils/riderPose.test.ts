import { describe, expect, it } from 'vitest';
import {
  buildTrack,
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
  type TrackNode,
  type TrackSpec,
} from '../../core';
import {
  airAt,
  deckFigure,
  DECK_SPRINGS,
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

const figureOf = (ride: RideResult, crash?: Ragdoll): RideFigure => ({ ride, crash, motion: rideMotion(ride) });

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
    expect(end.arm2).toBeLessThan(-1.2);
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
