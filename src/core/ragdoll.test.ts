import { describe, expect, it } from 'vitest';
import {
  RAGDOLL_MAX_TIME,
  REST_TIME,
  RIDER_HEIGHT,
  RIDER_JOINTS,
  RIDER_PARTS,
  RIDER_SHAPES,
  seatedPose,
  simulateRagdoll,
  STILL_SPEED,
  STILL_SPIN,
  type Ragdoll,
  type RagdollPose,
} from './ragdoll';
import { DEFAULT_RIDE, simulateRide, type RideParams, type RideResult } from './ride';
import { buildTrack, TRACK_START, type PieceKind, type Point, type TrackNode } from './track';
import { boxCorners } from './utils/boxCorners';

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
const CRASH_PIECES: readonly PieceKind[] = ['curve-down', 'curve-down', 'curve-down', 'curve-down'];
const crashTrack = (pieces: readonly PieceKind[] = CRASH_PIECES): TrackNode[] => buildTrack({ ...TRACK_START, pieces });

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
    const { ride, crash } = run(nodes, { ...lossless, startSpeed: 12 });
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

  describe('seatedPose', () => {
    it('keeps the rider leaning back relative to the track tangent', () => {
      const flat = seatedPose({ x: 0, y: 0 }, 0).torso.angle;
      const steepHeading = -Math.PI / 3;
      const steep = seatedPose({ x: 0, y: 0 }, steepHeading).torso.angle;

      expect(flat).toBeGreaterThan(0);
      expect(steep - steepHeading).toBeCloseTo(flat);
    });
  });

  it('rests well before the time cap after a bump and a drop', () => {
    const nodes = crashTrack();
    const { end, frames } = crashOf(nodes);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeLessThan(RAGDOLL_MAX_TIME / 2);
  });

  it('rests 0.5 s after the last visible movement', () => {
    const nodes = crashTrack(['straight', 'straight', 'curve-down', 'curve-down', 'curve-down']);
    const { end, crashEnd, frames } = crashOf(nodes);
    expect(REST_TIME).toBe(0.5);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeCloseTo(crashEnd + REST_TIME);
  });

  it('rests no later than that when the physics puts the rider to sleep first', () => {
    const nodes = crashTrack(['bump', 'straight', 'curve-down', 'bump']);
    const { end, crashEnd, frames } = crashOf(nodes);
    expect(end).toBe('rest');
    expect(frames.at(-1)?.t).toBeLessThan(crashEnd + REST_TIME - DEFAULT_RIDE.dt / 2);
  });

  it('comes to rest above the ground', () => {
    const nodes = crashTrack();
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
      hops: [],
      exitVelocity: { x: 0.3, y: 1 },
      dismount: undefined,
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
    ({ part, anchor, lower, upper }) => {
      const seat = seatedPose({ x: 0, y: 0 }, 0);
      const reach =
        Math.hypot(anchor.x - seat.torso.x, anchor.y - seat.torso.y) +
        Math.hypot(seat[part].x - anchor.x, seat[part].y - anchor.y);
      const { frames } = crashOf(crashTrack());
      const bends = frames.map(({ pose }) => pose[part].angle - pose.torso.angle);
      const gaps = frames.map(({ pose }) => Math.hypot(pose[part].x - pose.torso.x, pose[part].y - pose.torso.y));
      expect(Math.min(...bends)).toBeGreaterThan(lower - JOINT_SLACK);
      expect(Math.max(...bends)).toBeLessThan(upper + JOINT_SLACK);
      expect(Math.max(...gaps)).toBeLessThan(reach + GAP_SLACK);
    },
  );

  it('ends the crash once the rider stops visibly moving', () => {
    const { frames, crashEnd } = crashOf(crashTrack());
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
    const first = crashOf(crashTrack());
    crashOf(crest(), { ...lossless, startSpeed: 12 });
    expect(crashOf(crashTrack())).toEqual(first);
  });

  it('stays finite after a fly-off with almost no speed', () => {
    const loop = flat(Array.from({ length: 30 }, (): PieceKind => 'curve-up'));
    const { ride, crash } = run(loop, { ...lossless, startSpeed: 14 });
    expect(ride.outcome).toBe('flew-off');
    expect(Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y)).toBeLessThan(0.1);
    if (!crash) throw new Error('expected a ragdoll');
    expect(values(crash).every(Number.isFinite)).toBe(true);
  });

  it('stays finite on the crash fixture', () => {
    expect(values(crashOf(crashTrack())).every(Number.isFinite)).toBe(true);
  });

  it.each([30, -30])('lands a rider launched at %s m/s on the ground', (x) => {
    const nodes = crashTrack();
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
    const nodes = crashTrack();
    const ride = simulateRide(nodes);
    simulateRagdoll(nodes, ride);
    expect(nodes).toEqual(crashTrack());
    expect(ride).toEqual(simulateRide(crashTrack()));
  });

  it('stops at the time cap', () => {
    const crash = crashOf(crashTrack(), {}, 0.1);
    expect(crash.end).toBe('cap');
    expect(crash.frames).toHaveLength(Math.round(0.1 / DEFAULT_RIDE.dt) + 1);
    expect(crash.frames.at(-1)?.t).toBeCloseTo(0.1);
  });

  it('has no crash to play when not a single step fits under the cap', () => {
    const crash = crashOf(crashTrack(), {}, 0);
    expect(crash.frames).toHaveLength(1);
    expect(crash).toMatchObject({ end: 'cap', crashEnd: 0 });
  });

  it('rejects a fly-off without samples', () => {
    const ride = simulateRide(crashTrack());
    expect(() => simulateRagdoll(crashTrack(), { ...ride, samples: [] })).toThrow('no samples');
  });

  it('rejects a fly-off beyond the end of the track', () => {
    const ride = simulateRide(crashTrack());
    expect(() => simulateRagdoll(crashTrack(), { ...ride, distance: 1000 })).toThrow('beyond the track');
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

const EDGE_SAMPLES = 100;
const ON_LINE = 1e-9;

const segmentsOf = (nodes: readonly TrackNode[]): (readonly [Point, Point])[] =>
  nodes.slice(1).map((to, i) => [nodes[i] ?? to, to] as const);

// how far a point is below the track, which lies to the rider's right
const depthOf = (segments: readonly (readonly [Point, Point])[], p: Point): number => {
  let nearest = Number.POSITIVE_INFINITY;
  let below = false;
  for (const [i, [a, b]] of segments.entries()) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const k = Math.max(0, Math.min(1, along));
    const distance = Math.hypot(a.x + dx * k - p.x, a.y + dy * k - p.y);
    if (distance >= nearest) continue;
    nearest = distance;
    // nothing is there to go through past the ends of the track
    const overhang = (i === 0 && along < 0) || (i === segments.length - 1 && along > 1);
    below = !overhang && (dx * (p.y - a.y) - dy * (p.x - a.x)) / Math.hypot(dx, dy) < -ON_LINE;
  }
  return below ? nearest : -nearest;
};

const penetration = (nodes: readonly TrackNode[], pose: RagdollPose): number => {
  const segments = segmentsOf(nodes);
  return Math.max(
    ...RIDER_PARTS.map((part) => {
      const shape = RIDER_SHAPES[part];
      if (shape.kind === 'circle') return depthOf(segments, pose[part]) + shape.radius;
      const corners = boxCorners(pose[part], shape.width, shape.height);
      return Math.max(
        ...corners.flatMap((from, i) => {
          const to = corners[(i + 1) % corners.length] ?? from;
          return Array.from({ length: EDGE_SAMPLES }, (_, s) => {
            const k = s / EDGE_SAMPLES;
            return depthOf(segments, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
          });
        }),
      );
    }),
  );
};

const STEPS_PER_SEGMENT = 20;
// a loop comes back over itself, so only the track around the rider counts
const NEARBY = RIDER_HEIGHT + 0.3;

// every pose the ride can draw: the rider keeps a segment's heading right up to its end
const deepestOnRide = (nodes: readonly TrackNode[]): number =>
  Math.max(
    ...nodes.slice(1).flatMap((to, i) => {
      const from = nodes[i] ?? to;
      const first = Math.max(
        0,
        nodes.findLastIndex((n) => n.distance <= from.distance - NEARBY),
      );
      const last = nodes.findIndex((n) => n.distance >= to.distance + NEARBY);
      const around = nodes.slice(first, last === -1 ? nodes.length : last + 1);
      return Array.from({ length: STEPS_PER_SEGMENT + 1 }, (_, s) => {
        const k = s / STEPS_PER_SEGMENT;
        const origin = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
        return penetration(around, seatedPose(origin, to.heading));
      });
    }),
  );

const flyOffPoint = (nodes: TrackNode[], params: Partial<RideParams> = {}): RagdollPose => {
  const { ride } = run(nodes, params);
  const last = ride.samples.at(-1);
  if (ride.outcome !== 'flew-off' || !last) throw new Error('expected a fly-off');
  return seatedPose(last, last.heading);
};

describe('seatedPose', () => {
  it('is exactly where the ragdoll takes over, so the rider does not jump', () => {
    const nodes = crashTrack();
    const { ride, crash } = run(nodes);
    const last = ride.samples.at(-1);
    if (!last || !crash) throw new Error('expected a fly-off');
    const pose = seatedPose(last, last.heading);
    for (const part of RIDER_PARTS) {
      expect(crash.frames[0]?.pose[part].x).toBeCloseTo(pose[part].x, 9);
      expect(crash.frames[0]?.pose[part].y).toBeCloseTo(pose[part].y, 9);
      expect(crash.frames[0]?.pose[part].angle).toBeCloseTo(pose[part].angle, 9);
    }
  });

  it('sits the rider with legs forward and the torso leaning back', () => {
    const { torso, head, arm, leg } = seatedPose({ x: 0, y: 0 }, 0);
    expect(leg.angle).toBeGreaterThanOrEqual(Math.PI / 2);
    expect(leg.angle).toBeLessThan(Math.PI / 2 + 0.1);
    expect(leg.x).toBeGreaterThan(0);
    expect(torso.angle).toBeGreaterThan(0);
    expect(head.x).toBeLessThan(torso.x);
    expect(head.y).toBeGreaterThan(torso.y);
    expect(torso.y).toBeGreaterThan(leg.y);
    expect(arm.angle).toBeGreaterThan(torso.angle);
  });

  it('turns with the track heading', () => {
    const { torso, head, leg } = seatedPose({ x: 0, y: 0 }, Math.PI / 2);
    expect(leg.angle - seatedPose({ x: 0, y: 0 }, 0).leg.angle).toBeCloseTo(Math.PI / 2);
    expect(leg.y).toBeGreaterThan(torso.y);
    expect(head.y).toBeLessThan(torso.y);
    expect(head.x).toBeLessThan(torso.x);
  });

  it('touches the surface of a straight track with its lowest point', () => {
    const nodes = flat(['straight', 'straight']);
    expect(penetration(nodes, seatedPose({ x: 2, y: 10 }, 0))).toBeCloseTo(0, 6);
  });

  const deepest = (pieces: readonly PieceKind[]): number => deepestOnRide(buildTrack({ ...TRACK_START, pieces }));

  it.each([
    ['straights', ['straight', 'straight', 'straight']],
    ['crests', ['straight', 'curve-down', 'curve-down', 'straight']],
  ] as const)('sits on the surface while riding %s', (_name, pieces) => {
    expect(deepest(pieces)).toBeGreaterThanOrEqual(-1e-6);
    expect(deepest(pieces)).toBeLessThanOrEqual(1e-6);
  });

  it.each([
    ['curve-ups', ['straight', 'curve-up', 'curve-up', 'straight']],
    ['bumps', ['straight', 'bump', 'bump', 'straight']],
    ['a mix of bumps and curves', ['straight', 'bump', 'bump', 'curve-up', 'bump', 'curve-down', 'bump']],
  ] as const)('does not go through the track while riding %s', (_name, pieces) => {
    expect(deepest(pieces)).toBeLessThanOrEqual(0.01);
  });

  it.each([
    ['crest', crest(), { ...lossless, startSpeed: 12 }, 1e-6],
    ['crash fixture', crashTrack(), {}, 1e-6],
    ['loop', flat(Array.from({ length: 30 }, (): PieceKind => 'curve-up')), { ...lossless, startSpeed: 14 }, 0.01],
  ])('does not go through the track at a %s fly-off point', (_name, nodes, params, limit) => {
    expect(penetration(nodes, flyOffPoint(nodes, params))).toBeLessThanOrEqual(limit);
  });

  it.each([0, 1, Math.PI / 2, -2])('stays within RIDER_HEIGHT of its origin at heading %s', (heading) => {
    const pose = seatedPose({ x: 0, y: 0 }, heading);
    for (const part of RIDER_PARTS) {
      const shape = RIDER_SHAPES[part];
      const far =
        shape.kind === 'circle'
          ? [Math.hypot(pose[part].x, pose[part].y) + shape.radius]
          : boxCorners(pose[part], shape.width, shape.height).map(({ x, y }) => Math.hypot(x, y));
      expect(Math.max(...far)).toBeLessThanOrEqual(RIDER_HEIGHT);
    }
  });
});

describe('simulateRagdoll params', () => {
  it('falls faster under higher gravity from the same launch', () => {
    const nodes = crashTrack();
    const ride = simulateRide(nodes);
    const at = (gravity: number): number => {
      const crash = simulateRagdoll(nodes, ride, undefined, { ...DEFAULT_RIDE, gravity });
      const frame = crash?.frames.find((f) => f.t >= 0.15);
      if (!frame) throw new Error('no frame');
      return frame.pose.torso.y;
    };
    const drop = at(DEFAULT_RIDE.gravity) - at(DEFAULT_RIDE.gravity * 2);
    expect(drop).toBeGreaterThan(0.05);
    expect(drop).toBeLessThan(0.5 * DEFAULT_RIDE.gravity * 0.15 ** 2 * 1.5);
  });
});
