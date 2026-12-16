import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE, simulateRide, type RideParams, type RideResult } from './ride';
import { buildTrack, type PieceKind, type TrackNode } from './track';

const track = (startHeadingDeg: number, pieces: PieceKind[]): TrackNode[] =>
  buildTrack({ start: { x: 0, y: 10 }, startHeadingDeg, pieces });

const ride = (startHeadingDeg: number, pieces: PieceKind[], params: Partial<RideParams> = {}): RideResult =>
  simulateRide(track(startHeadingDeg, pieces), { ...DEFAULT_RIDE, ...params });

const lossless = { friction: 0, drag: 0 };
const CREST: PieceKind[] = ['straight', 'curve-down', 'straight'];
const CREST_NODE = 2;
const LONG_DESCENT: PieceKind[] = ['straight', 'straight', 'straight'];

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

  it('leaves a crest just above the critical speed sqrt(g/κ)', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: 6.2 });
    expect(result.outcome).toBe('flew-off');
    expect(result.distance).toBeCloseTo(CREST_NODE);
  });

  it('stays on that crest just below the critical speed', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: 6.05 });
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

  it('reports exit velocity along the heading at a level fly-off point', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: 6.5 });
    expect(result.exitVelocity.x).toBeCloseTo(6.5, 1);
    expect(result.exitVelocity.y).toBeCloseTo(0, 5);
  });

  it('points exit velocity downward when leaving a descending crest', () => {
    const result = ride(0, CREST, { ...lossless, startSpeed: 6.05 });
    const nodes = track(0, CREST);
    const exitNode = nodes.find((n) => Math.abs(n.distance - result.distance) < 1e-9);
    const speed = result.samples.at(-1)?.speed ?? 0;
    expect(result.outcome).toBe('flew-off');
    expect(result.exitVelocity.y).toBeLessThan(0);
    expect(result.exitVelocity.y).toBeCloseTo(speed * Math.sin(exitNode?.heading ?? 0), 5);
  });

  it('accelerates downhill and tracks the top speed', () => {
    const result = ride(-30, LONG_DESCENT);
    expect(result.topSpeed).toBeGreaterThan(DEFAULT_RIDE.startSpeed);
    expect(result.topSpeed).toBeCloseTo(result.samples.at(-1)?.speed ?? 0, 1);
  });

  it('loses speed to air drag', () => {
    expect(ride(-30, LONG_DESCENT, { drag: 0 }).topSpeed).toBeGreaterThan(ride(-30, LONG_DESCENT).topSpeed);
  });

  it('samples the final position at the end of the run', () => {
    const nodes = track(-20, ['straight', 'straight']);
    const last = simulateRide(nodes).samples.at(-1);
    expect(last?.x).toBeCloseTo(nodes.at(-1)?.x ?? 0);
    expect(last?.y).toBeCloseTo(nodes.at(-1)?.y ?? 0);
  });

  it('conserves energy on a lossless curved run-out', () => {
    const nodes = track(-50, ['straight', 'curve-up', 'curve-up']);
    const drop = (nodes[0]?.y ?? 0) - (nodes.at(-1)?.y ?? 0);
    const result = simulateRide(nodes, { ...DEFAULT_RIDE, ...lossless, startSpeed: 1 });
    expect(result.samples.at(-1)?.speed).toBeCloseTo(Math.sqrt(1 + 2 * DEFAULT_RIDE.gravity * drop), 1);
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

  it('gives up at the time limit', () => {
    const result = ride(-20, ['straight', 'straight'], { maxTime: 0.1 });
    expect(result.outcome).toBe('stalled');
    expect(result.time).toBeGreaterThanOrEqual(0.1);
  });

  it('is deterministic for the same track', () => {
    const nodes = track(-30, ['straight', 'curve-up', 'bump', 'straight']);
    expect(simulateRide(nodes)).toEqual(simulateRide(nodes));
  });

  it('rejects a track with no segments', () => {
    expect(() => simulateRide(track(0, []))).toThrow('at least one segment');
  });
});
