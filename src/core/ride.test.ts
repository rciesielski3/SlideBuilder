import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import { riderAt } from './replay';
import { DEFAULT_RIDE, LANDING_MAX_ANGLE, simulateRide, type RideParams, type RideResult } from './ride';
import { buildTrack, type PieceKind, type TrackNode } from './track';

const track = (startHeadingDeg: number, pieces: PieceKind[]): TrackNode[] =>
  buildTrack({ start: { x: 0, y: 10 }, startHeadingDeg, pieces });

const ride = (startHeadingDeg: number, pieces: PieceKind[], params: Partial<RideParams> = {}): RideResult =>
  simulateRide(track(startHeadingDeg, pieces), { ...DEFAULT_RIDE, ...params });

const lossless = { friction: 0, drag: 0 };
const CREST: PieceKind[] = ['straight', 'curve-down', 'straight'];
const CREST_NODE = 2;
const crestCriticalSpeed = (): number => {
  const nodes = track(0, CREST);
  const start = nodes[CREST_NODE];
  const next = nodes[CREST_NODE + 1];
  if (!start || !next) throw new Error('expected a crest segment');
  const curvature = Math.abs((next.heading - start.heading) / (next.distance - start.distance));
  return Math.sqrt(DEFAULT_RIDE.gravity / curvature);
};
const LONG_DESCENT: PieceKind[] = ['straight', 'straight', 'straight'];

const landingTrack = (angleOffsetDeg: number): TrackNode[] => {
  const speed = 6;
  const airtime = 0.5;
  const takeoff = { x: 1, y: 10 };
  const landing = {
    x: takeoff.x + speed * airtime,
    y: takeoff.y - 0.5 * DEFAULT_RIDE.gravity * airtime * airtime,
  };
  const flightAngle = Math.atan2(-DEFAULT_RIDE.gravity * airtime, speed);
  const landingAngle = flightAngle + (angleOffsetDeg * Math.PI) / 180;
  const beforeLanding = {
    x: landing.x - 2.5 * Math.cos(landingAngle),
    y: landing.y - 2.5 * Math.sin(landingAngle),
  };
  return [
    { x: 0, y: 10, heading: 0, distance: 0 },
    { ...takeoff, heading: 0, distance: 1 },
    { ...beforeLanding, heading: (-30 * Math.PI) / 180, distance: 1.8 },
    { ...landing, heading: landingAngle, distance: 4 },
    {
      x: landing.x + 2 * Math.cos(landingAngle),
      y: landing.y + 2 * Math.sin(landingAngle),
      heading: landingAngle,
      distance: 6,
    },
  ];
};

const noLandingTrack = (angle = 0): TrackNode[] => {
  const first = { x: Math.cos(angle), y: 10 + Math.sin(angle) };
  return [
    { x: 0, y: 10, heading: angle, distance: 0 },
    { ...first, heading: angle, distance: 1 },
    {
      x: first.x + 0.2 * Math.cos(angle),
      y: -100,
      heading: angle - Math.PI / 2,
      distance: 1.2,
    },
  ];
};

describe('simulateRide', () => {
  it('finishes a gentle downhill slide at the track end', () => {
    const pieces: PieceKind[] = ['straight', 'straight', 'curve-up', 'straight'];
    const result = ride(-20, pieces);
    expect(result.outcome).toBe('finished');
    expect(result.distance).toBeCloseTo(track(-20, pieces).at(-1)?.distance ?? 0);
  });

  it('starts moving from rest on a slope', () => {
    const result = ride(-40, ['straight', 'straight'], { startSpeed: 0 });
    expect(result.outcome).toBe('finished');
    expect(result.topSpeed).toBeGreaterThan(5);
  });

  it('stalls on a flat track once friction wins', () => {
    expect(ride(0, ['straight', 'straight', 'straight', 'straight']).outcome).toBe('stalled');
  });

  it('stalls when the climb is too steep for the entry speed', () => {
    const result = ride(0, ['curve-up', 'curve-up', 'straight'], { startSpeed: 2 });
    expect(result.outcome).toBe('stalled');
    expect(result.topSpeed).toBe(2);
  });

  it('lands a clean hop from a crest just above the critical speed sqrt(g/κ)', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: crestCriticalSpeed() + 0.3 });
    expect(result.outcome).toBe('finished');
    expect(result.distance).toBeGreaterThan(CREST_NODE);
    expect(result.hops.length).toBeGreaterThan(0);
  });

  it('stays on that crest just below the critical speed', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: crestCriticalSpeed() - 0.3 });
    expect(result.distance).toBeGreaterThan(CREST_NODE + 0.1);
  });

  it('rides over a crest slowly enough to finish', () => {
    expect(ride(0, CREST, { ...lossless, startSpeed: 3 }).outcome).toBe('finished');
  });

  it('flies off the bump crest after a long, fast descent', () => {
    const result = ride(-45, ['straight', 'straight', 'straight', 'straight', 'curve-up', 'bump', 'straight']);
    expect(result.outcome).toBe('flew-off');
    expect(result.distance).toBeGreaterThanOrEqual(10);
    expect(result.distance).toBeLessThanOrEqual(13);
  });

  it('finishes after a moderate-speed bump hop and flies off at high speed', () => {
    const pieces: PieceKind[] = ['bump', 'straight'];
    const moderate = ride(-30, pieces, { ...lossless, startSpeed: 4 });
    const fast = ride(-30, pieces, { ...lossless, startSpeed: 12 });
    expect(moderate.outcome).toBe('finished');
    expect(moderate.hops.length).toBeGreaterThan(0);
    expect(fast.outcome).toBe('flew-off');
    const hop = moderate.hops[0];
    if (!hop) throw new Error('expected a recorded hop');
    const takeoff = moderate.samples.find((sample) => sample.t === hop.takeoffT);
    const flightSamples = moderate.samples.filter((sample) => sample.t > hop.takeoffT && sample.t < hop.landingT);
    if (!takeoff || flightSamples.length === 0) throw new Error('expected flight samples');
    for (const sample of flightSamples) {
      const elapsed = sample.t - hop.takeoffT;
      expect(sample.x).toBeCloseTo(takeoff.x + takeoff.speed * Math.cos(takeoff.heading) * elapsed, 8);
      expect(sample.y).toBeCloseTo(
        takeoff.y +
          takeoff.speed * Math.sin(takeoff.heading) * elapsed -
          0.5 * DEFAULT_RIDE.gravity * elapsed * elapsed,
        8,
      );
      expect(riderAt(moderate, sample.t)).toMatchObject({
        x: sample.x,
        y: sample.y,
        heading: sample.heading,
      });
    }
  });

  it('records strictly increasing sample times on a ride with a hop', () => {
    const result = ride(-30, ['bump', 'straight'], { ...lossless, startSpeed: 4 });
    expect(result.hops.length).toBeGreaterThan(0);
    const times = result.samples.map(({ t }) => t);
    expect(times.every((time, index) => index === 0 || time > (times[index - 1] ?? time))).toBe(true);
  });

  it('accepts landings below and rejects landings above the angle threshold', () => {
    const thresholdDeg = (LANDING_MAX_ANGLE * 180) / Math.PI;
    const clean = simulateRide(landingTrack(thresholdDeg - 0.1), {
      ...DEFAULT_RIDE,
      ...lossless,
      startSpeed: 6,
    });
    const bad = simulateRide(landingTrack(thresholdDeg + 0.1), { ...DEFAULT_RIDE, ...lossless, startSpeed: 6 });
    expect(clean.outcome).toBe('finished');
    expect(clean.hops).toHaveLength(1);
    expect(bad.outcome).toBe('flew-off');
    expect(bad.hops).toEqual([]);
    expect(bad.samples.at(-1)).toMatchObject({ x: 1, y: 10 });
    expect(bad.samples.at(-1)?.t).toBe(bad.time);
  });

  it('does not land on an intersecting span from underneath', () => {
    const nodes = landingTrack((LANDING_MAX_ANGLE * 180) / Math.PI - 0.1).map((node, index) =>
      index >= 3 ? { ...node, heading: Math.PI } : node,
    );
    const result = simulateRide(nodes, { ...DEFAULT_RIDE, ...lossless, startSpeed: 6 });
    expect(result.outcome).toBe('flew-off');
    expect(result.hops).toEqual([]);
    expect(result.samples.at(-1)).toMatchObject({ x: 1, y: 10 });
  });

  it('flies off from a takeoff near the end when no track lies ahead', () => {
    const result = simulateRide(noLandingTrack(), { ...DEFAULT_RIDE, ...lossless, startSpeed: 6 });
    expect(result.outcome).toBe('flew-off');
    expect(result.hops).toEqual([]);
    expect(result.samples.at(-1)).toMatchObject({ x: 1, y: 10 });
  });

  const FULL_LOOP = Array.from({ length: 30 }, (): PieceKind => 'curve-up');
  const quarterLoop = (): number => (track(0, FULL_LOOP).at(-1)?.distance ?? 0) / 4;

  it('stays on a concave arc past vertical while fast enough', () => {
    expect(ride(0, FULL_LOOP, { ...lossless, startSpeed: 25 }).outcome).toBe('finished');
  });

  it('drops off the overhang of a concave arc when too slow', () => {
    const result = ride(0, FULL_LOOP, { ...lossless, startSpeed: 17 });
    expect(result.outcome).toBe('flew-off');
    expect(result.distance).toBeGreaterThan(quarterLoop());
  });

  it('falls rather than stalls when it stops past vertical', () => {
    const result = ride(0, FULL_LOOP, { ...lossless, startSpeed: 14 });
    const last = result.samples.at(-1);
    expect(result.outcome).toBe('flew-off');
    expect(Math.hypot(result.exitVelocity.x, result.exitVelocity.y)).toBeLessThan(0.1);
    expect(riderAt(result, result.time + 0.5).y).toBeLessThan((last?.y ?? 0) - 1);
  });

  it('reports exit velocity along the heading at a level fly-off point', () => {
    const startSpeed = crestCriticalSpeed() + 2.5;
    const result = ride(0, CREST, { ...lossless, startSpeed });
    expect(result.exitVelocity.x).toBeCloseTo(startSpeed, 1);
    expect(result.exitVelocity.y).toBeCloseTo(0, 5);
  });

  it('points exit velocity downward when a hop has no landing ahead', () => {
    const nodes = noLandingTrack((-20 * Math.PI) / 180);
    const result = simulateRide(nodes, {
      ...DEFAULT_RIDE,
      ...lossless,
      startSpeed: 6.05,
    });
    const exitNode = nodes.find((n) => Math.abs(n.distance - result.distance) < 1e-9);
    const speed = result.samples.at(-1)?.speed ?? 0;
    expect(result.outcome).toBe('flew-off');
    expect(result.exitVelocity.y).toBeLessThan(0);
    expect(result.exitVelocity.y).toBeCloseTo(speed * Math.sin(exitNode?.heading ?? 0), 5);
  });

  it('accelerates downhill and tracks the top speed', () => {
    const result = ride(-30, LONG_DESCENT);
    expect(result.topSpeed).toBeGreaterThan(DEFAULT_RIDE.startSpeed);
    expect(result.topSpeed).toBeCloseTo(Math.hypot(result.exitVelocity.x, result.exitVelocity.y), 1);
  });

  it('loses speed to air drag', () => {
    expect(ride(-30, LONG_DESCENT, { drag: 0 }).topSpeed).toBeGreaterThan(ride(-30, LONG_DESCENT).topSpeed);
  });

  it('records the heading of the track under the rider', () => {
    const nodes = buildTrack(DEMO_TRACK);
    const { samples } = simulateRide(nodes);
    expect(samples[0]?.heading).toBe(nodes[1]?.heading);
    expect(new Set(samples.map((s) => s.heading)).size).toBeGreaterThan(1);
  });

  it('samples the final position at the end of the run', () => {
    const nodes = track(-20, ['straight', 'straight']);
    const end = nodes.at(-1);
    const takeoff = simulateRide(nodes).samples.find((s) => s.x === end?.x);
    expect(takeoff?.x).toBeCloseTo(end?.x ?? 0);
    expect(takeoff?.y).toBeCloseTo(end?.y ?? 0);
  });

  it('conserves energy on a lossless curved run-out', () => {
    const nodes = track(-50, ['straight', 'curve-up', 'curve-up']);
    const drop = (nodes[0]?.y ?? 0) - (nodes.at(-1)?.y ?? 0);
    const result = simulateRide(nodes, { ...DEFAULT_RIDE, ...lossless, startSpeed: 1 });
    expect(Math.hypot(result.exitVelocity.x, result.exitVelocity.y)).toBeCloseTo(
      Math.sqrt(1 + 2 * DEFAULT_RIDE.gravity * drop),
      1,
    );
  });

  it('stops on the flat after the friction stopping distance v²/(2μg)', () => {
    const result = ride(0, ['straight', 'straight', 'straight'], { drag: 0, friction: 0.05, startSpeed: 2 });
    expect(result.outcome).toBe('stalled');
    expect(result.distance).toBeCloseTo(4 / (2 * 0.05 * DEFAULT_RIDE.gravity), 1);
  });

  it('crosses several short segments in one large step without lagging', () => {
    const result = ride(0, ['curve-up', 'curve-down'], { ...lossless, startSpeed: 20, dt: 0.05 });
    expect(result.outcome).toBe('flew-off');
    expect(result.distance).toBeCloseTo(CREST_NODE);
    expect(result.time).toBeLessThan(0.2);
  });

  it('times out when still moving at the time limit', () => {
    const result = ride(-20, ['straight', 'straight'], { maxTime: 0.1 });
    expect(result.outcome).toBe('timeout');
    expect(result.time).toBeGreaterThanOrEqual(0.1);
  });

  it('finishes rather than times out when the last step reaches the end', () => {
    const params = { ...lossless, startSpeed: 1.9 };
    const onTime = ride(0, ['straight'], { ...params, maxTime: 1.055 });
    const late = ride(0, ['straight'], { ...params, maxTime: 1.045 });
    expect([onTime.outcome, late.outcome]).toEqual(['finished', 'timeout']);
    expect(onTime.time).toBeGreaterThan(1.055);
    expect(late.distance).toBeLessThan(2);
  });

  it('leaves an inverted straight however fast', () => {
    const halfTurn = Array.from({ length: 15 }, (): PieceKind => 'curve-up');
    const result = ride(0, [...halfTurn, 'straight'], { ...lossless, startSpeed: 100 });
    expect(result.outcome).toBe('flew-off');
    expect(result.distance).toBeCloseTo(track(0, halfTurn).at(-1)?.distance ?? 0);
  });

  it('is deterministic for the same track', () => {
    const nodes = track(-30, ['straight', 'curve-up', 'bump', 'straight']);
    expect(simulateRide(nodes)).toEqual(simulateRide(nodes));
  });

  it('is deterministic when recording a hop', () => {
    const nodes = landingTrack(24.9);
    const params = { ...DEFAULT_RIDE, ...lossless, startSpeed: 6 };
    expect(simulateRide(nodes, params)).toEqual(simulateRide(nodes, params));
  });

  it('rejects a track with no segments', () => {
    expect(() => simulateRide(track(0, []))).toThrow('at least one segment');
  });
});
