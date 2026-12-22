import { describe, expect, it } from 'vitest';
import type { Ragdoll, RagdollPose } from './ragdoll';
import { playbackAt, riderAt, SLOWMO_SPEED, SLOWMO_WINDOW } from './replay';
import { DEFAULT_RIDE, simulateRide, type RideResult } from './ride';
import { buildTrack, TRACK_START } from './track';

const base: RideResult = {
  outcome: 'finished',
  distance: 2,
  topSpeed: 2,
  time: 1,
  hops: [],
  samples: [
    { x: 0, y: 0, t: 0, speed: 0, heading: 0 },
    { x: 1, y: 0, t: 0.5, speed: 2, heading: 0 },
    { x: 2, y: 0, t: 1, speed: 2, heading: 0 },
  ],
  exitVelocity: { x: 2, y: 1 },
  dismount: undefined,
};

describe('riderAt', () => {
  it('starts at the first sample', () => {
    expect(riderAt(base, 0)).toMatchObject({ x: 0, y: 0 });
  });

  it('clamps negative time to the start', () => {
    expect(riderAt(base, -1)).toMatchObject({ x: 0, y: 0 });
  });

  it('holds the latest sample reached', () => {
    expect(riderAt(base, 0.7)).toMatchObject({ x: 1, y: 0 });
  });

  it('rests at the last sample after a finished or stalled ride', () => {
    expect(riderAt(base, 5)).toMatchObject({ x: 2, y: 0 });
  });

  it('follows a ballistic arc after flying off', () => {
    const p = riderAt({ ...base, outcome: 'flew-off' }, 2, 10);
    expect(p.x).toBeCloseTo(4);
    expect(p.y).toBeCloseTo(1 - 5);
  });

  it('rejects a ride without samples', () => {
    expect(() => riderAt({ ...base, samples: [] }, 0)).toThrow('no samples');
  });
});

const poseAt = (x: number): RagdollPose => {
  const pose = { x, y: 0, angle: 0 };
  return { torso: pose, head: pose, arm: pose, leg: pose };
};

const crashLasting = (crashEnd: number): Ragdoll => ({
  frames: Array.from({ length: 11 }, (_, i) => ({ t: (crashEnd * i) / 8, pose: poseAt(i) })),
  end: 'rest',
  groundY: -1,
  crashEnd,
});

describe('playbackAt', () => {
  const flown: RideResult = { ...base, outcome: 'flew-off' };
  const crash = crashLasting(4);
  const slowDuration = SLOWMO_WINDOW / SLOWMO_SPEED;
  const slowStart = flown.time + crash.crashEnd;
  const doneAt = slowStart + slowDuration;
  const step = 1e-9;

  const at = (elapsed: number, ragdoll: Ragdoll = crash): [string, number | undefined] => {
    const playback = playbackAt(flown, ragdoll, elapsed);
    return [playback.phase, playback.phase === 'ride' ? undefined : playback.pose?.torso.x];
  };

  it('replays at most the last 1.2 s of a long crash at 0.4x, about 3 s on screen', () => {
    expect([SLOWMO_WINDOW, SLOWMO_SPEED]).toEqual([1.2, 0.4]);
    expect(at(slowStart + 3 - 1e-6)[0]).toBe('slowmo');
    expect(at(slowStart + 3 + 1e-6)[0]).toBe('done');
  });

  it('plays the ride until it ends', () => {
    expect(playbackAt(flown, crash, 0.7)).toEqual({ phase: 'ride', rider: riderAt(flown, 0.7) });
    expect(at(flown.time - step)).toEqual(['ride', undefined]);
  });

  it('carries the speed of the sample being ridden', () => {
    expect(playbackAt(base, undefined, 0.7)).toMatchObject({ rider: { speed: 2 } });
  });

  it('then plays the crash at real speed', () => {
    expect(at(flown.time)).toEqual(['crash', 0]);
    expect(at(flown.time + 1.2)).toEqual(['crash', 2]);
    expect(at(slowStart - step)).toEqual(['crash', 7]);
  });

  it('then replays the end of the crash in slow motion', () => {
    expect(at(slowStart)).toEqual(['slowmo', 5]);
    expect(at(slowStart + 0.6 / SLOWMO_SPEED)).toEqual(['slowmo', 6]);
    expect(at(doneAt - 1e-6)).toEqual(['slowmo', 7]);
  });

  it('finishes on the resting frame', () => {
    expect(at(doneAt + 1e-6)).toEqual(['done', 10]);
  });

  it('replays a crash shorter than the slow-motion window from its start', () => {
    const short = crashLasting(1);
    expect(at(flown.time + 1, short)).toEqual(['slowmo', 0]);
    expect(at(flown.time + 1 + 1 / SLOWMO_SPEED + 1e-6, short)).toEqual(['done', 10]);
  });

  it('goes straight to done when no body ever moves', () => {
    expect(at(flown.time, crashLasting(0))).toEqual(['done', 10]);
  });

  it('goes from the ride straight to done without a crash', () => {
    expect(playbackAt(base, undefined, 0)).toMatchObject({ phase: 'ride' });
    expect(playbackAt(base, undefined, base.time)).toEqual({ phase: 'done', rider: base.samples.at(-1) });
  });
});

describe('playbackAt gravity', () => {
  it('drops the airborne rider faster under higher gravity', () => {
    const nodes = buildTrack({ ...TRACK_START, pieces: ['straight'] });
    const ride = simulateRide(nodes, { ...DEFAULT_RIDE, startSpeed: 20 });
    const t = ride.time + 0.5;
    const light = playbackAt(ride, undefined, t, 5);
    const heavy = playbackAt(ride, undefined, t, 20);
    if (light.phase !== 'done' || heavy.phase !== 'done') throw new Error('expected done');
    expect(heavy.rider.y).toBeLessThan(light.rider.y);
  });
});
