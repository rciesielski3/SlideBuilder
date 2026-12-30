import { describe, expect, it } from 'vitest';
import { impactOf } from '../../core';
import { RECORDED, recordedRun } from '../recordedRides';
import { GAUGE_MAX_KMH } from './gauge';
import { outcomeSound, rideCues, speedLevel } from './rideCues';

const run = (name: keyof typeof RECORDED): ReturnType<typeof recordedRun> => recordedRun(name);

const events = (name: keyof typeof RECORDED): string[] => {
  const { ride, crash, nodes } = run(name);
  return rideCues(ride, crash, nodes).map((cue) => cue.event);
};

describe('rideCues on recorded rides', () => {
  it.each([
    ['hopAndFeet', ['takeoff', 'hopland', 'feet']],
    ['twoHopsAndFeet', ['takeoff', 'hopland', 'takeoff', 'hopland', 'feet']],
    ['feetNoHop', ['feet']],
    ['fellWithHopAndStars', ['takeoff', 'hopland', 'fall']],
    ['fellOneStar', ['fall']],
    ['flewOff', ['fall']],
    ['flewOffMidSlide', ['fall']],
    ['flewOffAfterHop', ['takeoff', 'hopland', 'fall']],
    ['stalled', []],
  ] as const)('gives %s the cues %j', (name, expected) => {
    expect(events(name)).toEqual(expected);
  });

  it('has as many takeoffs as landings as hops', () => {
    for (const name of Object.keys(RECORDED) as (keyof typeof RECORDED)[]) {
      const { ride } = run(name);
      const list = events(name);
      expect(list.filter((e) => e === 'takeoff')).toHaveLength(ride.hops.length);
      expect(list.filter((e) => e === 'hopland')).toHaveLength(ride.hops.length);
    }
  });

  it('puts every cue in time order, each hop landing after its takeoff and the end last', () => {
    for (const name of Object.keys(RECORDED) as (keyof typeof RECORDED)[]) {
      const { ride, crash, nodes } = run(name);
      const times = rideCues(ride, crash, nodes).map((cue) => cue.t);
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
  });

  it('puts the takeoff and the landing of a hop where the ride says', () => {
    const { ride, crash, nodes } = run('hopAndFeet');
    const [hop] = ride.hops;
    expect(rideCues(ride, crash, nodes).slice(0, 2)).toEqual([
      { t: hop?.takeoffT, event: 'takeoff' },
      { t: hop?.landingT, event: 'hopland' },
    ]);
  });

  it('lands on the feet at the finish', () => {
    const { ride, crash, nodes } = run('hopAndFeet');
    expect(rideCues(ride, crash, nodes).at(-1)).toEqual({ t: ride.time, event: 'feet' });
  });

  it('falls at the first touch of the ground after the finish, ground touch of a flight off the track too', () => {
    for (const name of ['fellOneStar', 'flewOff'] as const) {
      const { ride, crash, nodes } = run(name);
      if (!crash) throw new Error('expected a ragdoll');
      const fall = rideCues(ride, crash, nodes).at(-1);
      expect(fall?.event).toBe('fall');
      const impactAt = ride.time + (impactOf(crash)?.t ?? 0);
      expect(fall?.t).toBeLessThanOrEqual(impactAt);
      expect(fall?.t).toBeGreaterThanOrEqual(impactAt - 0.1);
    }
  });

  it('falls when a rider thrown off the middle of the slide first hits the slide, long before the ground', () => {
    const { ride, crash, nodes } = run('flewOffMidSlide');
    if (!crash) throw new Error('expected a ragdoll');
    const fall = rideCues(ride, crash, nodes).at(-1);
    expect(fall?.event).toBe('fall');
    expect((fall?.t ?? 0) - ride.time).toBeLessThan((impactOf(crash)?.t ?? 0) - 0.5);
    expect((fall?.t ?? 0) - ride.time).toBeGreaterThan(0.2);
  });

  it('never puts the fall after the end of the crash, even when the touch comes later', () => {
    const { ride, crash, nodes } = run('flewOff');
    if (!crash) throw new Error('expected a ragdoll');
    const early = { ...crash, crashEnd: 0.1 };
    expect(impactOf(early)?.t ?? 0).toBeGreaterThan(0.1);
    expect(rideCues(ride, early, nodes).at(-1)).toEqual({ t: ride.time + 0.1, event: 'fall' });
  });

  it('leaves the fall out until the ragdoll is known and gives the same cues for the same ride', () => {
    const { ride, crash, nodes } = run('flewOffAfterHop');
    expect(rideCues(ride, undefined, nodes).map((cue) => cue.event)).toEqual(['takeoff', 'hopland']);
    expect(rideCues(ride, crash, nodes)).toEqual(rideCues(ride, crash, nodes));
  });
});

describe('outcomeSound', () => {
  it.each([
    ['hopAndFeet', 'feet'],
    ['fellOneStar', 'fall'],
    ['flewOff', 'fall'],
    ['stalled', undefined],
  ] as const)('is %s for %s', (name, expected) => {
    expect(outcomeSound(run(name).ride)).toBe(expected);
  });
});

describe('speedLevel', () => {
  it('follows the speedometer: 0 at rest, half at half the scale, 1 from the top of the scale', () => {
    expect(speedLevel({ speed: 0 })).toBe(0);
    expect(speedLevel({ speed: GAUGE_MAX_KMH / 2 / 3.6 })).toBeCloseTo(0.5, 1);
    expect(speedLevel({ speed: GAUGE_MAX_KMH / 3.6 })).toBe(1);
    expect(speedLevel({ speed: 100 })).toBe(1);
  });

  it('stays within 0 and 1 on every sample of a recorded ride', () => {
    const { ride } = run('hopAndFeet');
    for (const sample of ride.samples) {
      expect(speedLevel(sample)).toBeGreaterThanOrEqual(0);
      expect(speedLevel(sample)).toBeLessThanOrEqual(1);
    }
  });
});
