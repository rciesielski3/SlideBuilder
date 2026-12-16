import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import { simulateRagdoll, type Ragdoll, type RiderPart } from './ragdoll';
import { DEFAULT_RIDE, simulateRide, type RideParams, type RideResult } from './ride';
import { buildTrack, type PieceKind, type TrackNode } from './track';

const lossless = { friction: 0, drag: 0 };
const PARTS: RiderPart[] = ['torso', 'head', 'arm', 'leg'];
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
  crash.frames.flatMap((f) => [f.t, ...PARTS.flatMap((p) => [f.pose[p].x, f.pose[p].y, f.pose[p].angle])]);

describe('simulateRagdoll', () => {
  it('continues from the exit velocity', () => {
    const nodes = crest();
    const { ride, crash } = run(nodes, { ...lossless, startSpeed: 6.5 });
    const [first, second] = crash?.frames ?? [];
    if (!first || !second) throw new Error('expected frames');
    const exit = Math.atan2(ride.exitVelocity.y, ride.exitVelocity.x);
    for (const part of PARTS) {
      const vx = (second.pose[part].x - first.pose[part].x) / DEFAULT_RIDE.dt;
      const vy = (second.pose[part].y - first.pose[part].y) / DEFAULT_RIDE.dt;
      expect(Math.abs(Math.atan2(vy, vx) - exit)).toBeLessThan(0.03);
      expect(Math.hypot(vx, vy)).toBeCloseTo(Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y), 1);
    }
  });

  it('rests well before the time cap after a bump and a drop', () => {
    const nodes = buildTrack({ ...DEMO_TRACK, pieces: ['bump', 'curve-down', 'straight', 'straight'] });
    expect(crashOf(nodes).end).toBe('rest');
  });

  it('rests once nothing visibly moves, even if planck keeps the bodies awake', () => {
    const nodes = buildTrack({ ...DEMO_TRACK, pieces: ['bump', 'straight', 'curve-down'] });
    const { end, crashEnd, frames } = crashOf(nodes);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeCloseTo(crashEnd + 0.5);
  });

  it('comes to rest above the ground', () => {
    const nodes = demo();
    const crash = crashOf(nodes);
    const last = crash.frames.at(-1);
    expect(crash.end).toBe('rest');
    expect(crash.groundY).toBeLessThan(Math.min(...nodes.map((n) => n.y)));
    for (const part of PARTS) expect(last?.pose[part].y).toBeGreaterThan(crash.groundY - 0.02);
  });

  it('comes to rest on the track rather than falling through to the ground', () => {
    const nodes = flat(Array.from({ length: 8 }, (): PieceKind => 'straight'));
    const launch: RideResult = {
      outcome: 'flew-off',
      distance: 8,
      topSpeed: 1,
      time: 1,
      samples: [{ x: 8, y: 10, t: 1, speed: 1 }],
      exitVelocity: { x: 0.3, y: 1 },
    };
    const crash = simulateRagdoll(nodes, launch);
    const last = crash?.frames.at(-1);
    if (!crash || !last) throw new Error('expected a ragdoll');
    expect(crash.end).toBe('rest');
    for (const part of PARTS) {
      expect(last.pose[part].y).toBeGreaterThan(crash.groundY + 0.5);
      expect(last.pose[part].y).toBeGreaterThan(10);
      expect(last.pose[part].y).toBeLessThan(10.3);
    }
  });

  it.each([
    ['head', -0.5, 0.5, 0.31],
    ['arm', -2.5, 2.5, 0.34],
    ['leg', -0.5, 1.8, 0.41],
  ] as const)('keeps the %s attached to the torso within its joint limits', (part, lower, upper, reach) => {
    const { frames } = crashOf(demo());
    const bends = frames.map(({ pose }) => pose[part].angle - pose.torso.angle);
    const gaps = frames.map(({ pose }) => Math.hypot(pose[part].x - pose.torso.x, pose[part].y - pose.torso.y));
    expect(Math.min(...bends)).toBeGreaterThan(lower - JOINT_SLACK);
    expect(Math.max(...bends)).toBeLessThan(upper + JOINT_SLACK);
    expect(Math.max(...gaps)).toBeLessThan(reach + GAP_SLACK);
  });

  it('ends the crash at the last visible movement', () => {
    const { frames, crashEnd } = crashOf(demo());
    const movedAt = frames.slice(1).flatMap((frame, i) => {
      const before = frames[i]?.pose ?? frame.pose;
      const moving = PARTS.some(
        (p) =>
          Math.hypot(frame.pose[p].x - before[p].x, frame.pose[p].y - before[p].y) > 0.01 * DEFAULT_RIDE.dt ||
          Math.abs(frame.pose[p].angle - before[p].angle) > 0.02 * DEFAULT_RIDE.dt,
      );
      return moving ? [frame.t] : [];
    });
    expect(movedAt.at(-1)).toBe(crashEnd);
    expect(crashEnd).toBeLessThan(frames.at(-1)?.t ?? 0);
  });

  it('gives identical frames however many other runs happen in between', () => {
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
    for (const part of PARTS) expect(last.pose[part].y).toBeGreaterThan(crash.groundY - 0.02);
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
