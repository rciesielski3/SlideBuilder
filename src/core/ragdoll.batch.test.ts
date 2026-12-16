import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import { RIDER_JOINTS, simulateRagdoll, type Ragdoll } from './ragdoll';
import { simulateRide } from './ride';
import { randomPieces } from './simReport';
import { buildTrack } from './track';
import { createRng } from './utils/rng';

const CRASHES = 50;
// a generator that stops producing fly-offs must fail the test, not hang it
const MAX_ATTEMPTS = 500;
const WORST_SLACK = 0.35;
const LASTING_SLACK = 0.25;
const LASTING_FRAMES = 2;

const randomCrashes = (seed: number, count: number): Ragdoll[] => {
  const rng = createRng(seed);
  const crashes: Ragdoll[] = [];
  for (let attempt = 0; attempt < MAX_ATTEMPTS && crashes.length < count; attempt++) {
    const nodes = buildTrack({ ...DEMO_TRACK, pieces: randomPieces(rng) });
    const crash = simulateRagdoll(nodes, simulateRide(nodes));
    if (crash) crashes.push(crash);
  }
  return crashes;
};

const overshoots = (crash: Ragdoll, { part, lower, upper }: (typeof RIDER_JOINTS)[number]): number[] =>
  crash.frames.map(({ pose }) => {
    const bend = pose[part].angle - pose.torso.angle;
    return Math.max(bend - upper, lower - bend);
  });

const longestRun = (values: readonly number[], above: number): number => {
  let run = 0;
  return values.reduce((longest, value) => {
    run = value > above ? run + 1 : 0;
    return Math.max(longest, run);
  }, 0);
};

describe('simulateRagdoll over random crashes', () => {
  it('keeps every joint close to its limits', { timeout: 30_000 }, () => {
    const crashes = randomCrashes(1, CRASHES);
    expect(crashes).toHaveLength(CRASHES);
    for (const { end } of crashes) expect(end).toBe('rest');
    const joints = crashes.flatMap((crash) => RIDER_JOINTS.map((joint) => overshoots(crash, joint)));
    expect(Math.max(...joints.map((o) => Math.max(...o)))).toBeLessThanOrEqual(WORST_SLACK);
    expect(Math.max(...joints.map((o) => longestRun(o, LASTING_SLACK)))).toBeLessThanOrEqual(LASTING_FRAMES);
  });
});
