import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import {
  RAGDOLL_MAX_TIME,
  REST_TIME,
  RIDER_CENTRES,
  RIDER_JOINTS,
  RIDER_PARTS,
  simulateRagdoll,
  standingPose,
  STILL_SPEED,
  STILL_SPIN,
  type Ragdoll,
  type RagdollPose,
} from './ragdoll';
import { DEFAULT_RIDE, simulateRide, type RideParams, type RideResult } from './ride';
import { buildTrack, type PieceKind, type TrackNode } from './track';

const lossless = { friction: 0, drag: 0 };
// planck lets a limit give for a step or two on a hard impact
const JOINT_SLACK = 0.25;
const GAP_SLACK = 0.03;

const run = (
  nodes: TrackNode[],
  params: Partial<RideParams> = {},
  maxTime?: number,
): { ride: RideResult; crash: Ragdoll | undefined } => {
  const ride = simulateRide(nodes, { ...DEFAULT_RIDE, ...params });
  return { ride, crash: simulateRagdoll(nodes, ride, maxTime) };
};

const flat = (pieces: PieceKind[]): TrackNode[] => buildTrack({ start: { x: 0, y: 10 }, startHeadingDeg: 0, pieces });

const crest = (): TrackNode[] => flat(['straight', 'curve-down', 'straight']);
const demo = (): TrackNode[] => buildTrack(DEMO_TRACK);

const crashOf = (nodes: TrackNode[], params: Partial<RideParams> = {}, maxTime?: number): Ragdoll => {
  const { ride, crash } = run(nodes, params, maxTime);
  expect(ride.outcome).toBe('flew-off');
  if (!crash) throw new Error('expected a ragdoll');
  return crash;
};

const values = (crash: Ragdoll): number[] =>
  crash.frames.flatMap((f) => [f.t, ...RIDER_PARTS.flatMap((p) => [f.pose[p].x, f.pose[p].y, f.pose[p].angle])]);

describe('simulateRagdoll', () => {
  it('continues from the exit velocity', () => {
    const nodes = crest();
    const { ride, crash } = run(nodes, { ...lossless, startSpeed: 6.5 });
    const [first, second] = crash?.frames ?? [];
    if (!first || !second) throw new Error('expected frames');
    const exit = Math.atan2(ride.exitVelocity.y, ride.exitVelocity.x);
    for (const part of RIDER_PARTS) {
      const vx = (second.pose[part].x - first.pose[part].x) / DEFAULT_RIDE.dt;
      const vy = (second.pose[part].y - first.pose[part].y) / DEFAULT_RIDE.dt;
      expect(Math.abs(Math.atan2(vy, vx) - exit)).toBeLessThan(0.03);
      expect(Math.hypot(vx, vy)).toBeCloseTo(Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y), 1);
    }
  });

  it('rests well before the time cap after a bump and a drop', () => {
    const nodes = buildTrack({ ...DEMO_TRACK, pieces: ['bump', 'curve-down', 'straight', 'straight'] });
    const { end, frames } = crashOf(nodes);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeLessThan(RAGDOLL_MAX_TIME / 2);
  });

  it('rests 0.5 s after the last visible movement', () => {
    const nodes = buildTrack({ ...DEMO_TRACK, pieces: ['bump', 'straight', 'curve-down'] });
    const { end, crashEnd, frames } = crashOf(nodes);
    expect(REST_TIME).toBe(0.5);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeCloseTo(crashEnd + REST_TIME);
  });

  it('comes to rest above the ground', () => {
    const nodes = demo();
    const crash = crashOf(nodes);
    const last = crash.frames.at(-1);
    expect(crash.end).toBe('rest');
    expect(crash.groundY).toBeLessThan(Math.min(...nodes.map((n) => n.y)));
    for (const part of RIDER_PARTS) expect(last?.pose[part].y).toBeGreaterThan(crash.groundY - 0.02);
  });

  it('comes to rest on the track rather than falling through to the ground', () => {
    const nodes = flat(Array.from({ length: 8 }, (): PieceKind => 'straight'));
    const launch: RideResult = {
      outcome: 'flew-off',
      distance: 8,
      topSpeed: 1,
      time: 1,
      samples: [{ x: 8, y: 10, t: 1, speed: 1, heading: 0 }],
      exitVelocity: { x: 0.3, y: 1 },
    };
    const crash = simulateRagdoll(nodes, launch);
    const last = crash?.frames.at(-1);
    if (!crash || !last) throw new Error('expected a ragdoll');
    expect(crash.end).toBe('rest');
    for (const part of RIDER_PARTS) {
      expect(last.pose[part].y).toBeGreaterThan(crash.groundY + 0.5);
      expect(last.pose[part].y).toBeGreaterThan(10);
      expect(last.pose[part].y).toBeLessThan(10.3);
    }
  });

  it.each(RIDER_JOINTS)(
    'keeps the $part attached to the torso within its joint limits',
    ({ part, y, lower, upper }) => {
      const reach = Math.abs(y - RIDER_CENTRES.torso.y) + Math.abs(RIDER_CENTRES[part].y - y);
      const { frames } = crashOf(demo());
      const bends = frames.map(({ pose }) => pose[part].angle - pose.torso.angle);
      const gaps = frames.map(({ pose }) => Math.hypot(pose[part].x - pose.torso.x, pose[part].y - pose.torso.y));
      expect(Math.min(...bends)).toBeGreaterThan(lower - JOINT_SLACK);
      expect(Math.max(...bends)).toBeLessThan(upper + JOINT_SLACK);
      expect(Math.max(...gaps)).toBeLessThan(reach + GAP_SLACK);
    },
  );

  it('ends the crash once the rider stops visibly moving', () => {
    const { frames, crashEnd } = crashOf(demo());
    const end = frames.findIndex((f) => f.t === crashEnd);
    const atEnd = frames[end]?.pose;
    const earlier = frames[end - Math.round(REST_TIME / DEFAULT_RIDE.dt)]?.pose;
    if (!atEnd || !earlier) throw new Error('expected a crash longer than the rest time');
    const drifted = (pose: RagdollPose): boolean =>
      RIDER_PARTS.some(
        (p) =>
          Math.hypot(pose[p].x - atEnd[p].x, pose[p].y - atEnd[p].y) > STILL_SPEED * REST_TIME ||
          Math.abs(pose[p].angle - atEnd[p].angle) > STILL_SPIN * REST_TIME,
      );
    expect(frames.slice(end).some((f) => drifted(f.pose))).toBe(false);
    expect(drifted(earlier)).toBe(true);
    expect(crashEnd).toBeLessThan(frames.at(-1)?.t ?? 0);
  });

  it('gives identical frames when another track runs in between', () => {
    const first = crashOf(demo());
    crashOf(crest(), { ...lossless, startSpeed: 6.5 });
    expect(crashOf(demo())).toEqual(first);
  });

  it('stays finite after a fly-off with almost no speed', () => {
    const loop = flat(Array.from({ length: 12 }, (): PieceKind => 'curve-up'));
    const { ride, crash } = run(loop, { ...lossless, startSpeed: 9 });
    expect(ride.outcome).toBe('flew-off');
    expect(Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y)).toBeLessThan(0.1);
    if (!crash) throw new Error('expected a ragdoll');
    expect(values(crash).every(Number.isFinite)).toBe(true);
  });

  it('stays finite on the demo track', () => {
    expect(values(crashOf(demo())).every(Number.isFinite)).toBe(true);
  });

  it.each([30, -30])('lands a rider launched at %s m/s on the ground', (x) => {
    const nodes = demo();
    const ride = simulateRide(nodes);
    const crash = simulateRagdoll(nodes, { ...ride, exitVelocity: { x, y: 5 } });
    const last = crash?.frames.at(-1);
    if (!crash || !last) throw new Error('expected a ragdoll');
    expect(crash.end).toBe('rest');
    for (const part of RIDER_PARTS) expect(last.pose[part].y).toBeGreaterThan(crash.groundY - 0.02);
    expect(Math.min(...RIDER_PARTS.map((part) => last.pose[part].y))).toBeLessThan(crash.groundY + 0.2);
    expect(values(crash).every(Number.isFinite)).toBe(true);
  });

  it('leaves the ride and the track untouched', () => {
    const nodes = demo();
    const ride = simulateRide(nodes);
    simulateRagdoll(nodes, ride);
    expect(nodes).toEqual(demo());
    expect(ride).toEqual(simulateRide(demo()));
  });

  it('stops at the time cap', () => {
    const crash = crashOf(demo(), {}, 0.1);
    expect(crash.end).toBe('cap');
    expect(crash.frames).toHaveLength(Math.round(0.1 / DEFAULT_RIDE.dt) + 1);
    expect(crash.frames.at(-1)?.t).toBeCloseTo(0.1);
  });

  it('has no crash to play when not a single step fits under the cap', () => {
    const crash = crashOf(demo(), {}, 0);
    expect(crash.frames).toHaveLength(1);
    expect(crash).toMatchObject({ end: 'cap', crashEnd: 0 });
  });

  it('rejects a fly-off without samples', () => {
    const ride = simulateRide(demo());
    expect(() => simulateRagdoll(demo(), { ...ride, samples: [] })).toThrow('no samples');
  });

  it('rejects a fly-off beyond the end of the track', () => {
    const ride = simulateRide(demo());
    expect(() => simulateRagdoll(demo(), { ...ride, distance: 1000 })).toThrow('beyond the track');
  });

  it.each([
    ['finished', buildTrack({ start: { x: 0, y: 10 }, startHeadingDeg: -20, pieces: ['straight'] }), {}],
    ['stalled', flat(['straight', 'straight', 'straight', 'straight']), {}],
    ['timeout', flat(['straight']), { maxTime: 0.1 }],
  ] as const)('produces nothing for a %s ride', (outcome, nodes, params) => {
    const { ride, crash } = run(nodes, params);
    expect(ride.outcome).toBe(outcome);
    expect(crash).toBeUndefined();
  });
});

describe('standingPose', () => {
  it('is exactly where the ragdoll takes over, so the rider does not jump', () => {
    const nodes = demo();
    const { ride, crash } = run(nodes);
    const last = ride.samples.at(-1);
    if (!last || !crash) throw new Error('expected a fly-off');
    const pose = standingPose(last, last.heading);
    for (const part of RIDER_PARTS) {
      expect(crash.frames[0]?.pose[part].x).toBeCloseTo(pose[part].x, 9);
      expect(crash.frames[0]?.pose[part].y).toBeCloseTo(pose[part].y, 9);
      expect(crash.frames[0]?.pose[part].angle).toBeCloseTo(pose[part].angle, 9);
    }
  });

  it('stands the rider across the track heading', () => {
    const pose = standingPose({ x: 0, y: 0 }, Math.PI / 2);
    expect(pose.head.x).toBeLessThan(pose.torso.x);
    expect(pose.torso.x).toBeLessThan(pose.leg.x);
    expect(pose.head.y).toBeCloseTo(0);
  });
});
