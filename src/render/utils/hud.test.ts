import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../locale';
import { playbackAt, type PieceKind } from '../../core';
import { initialFlow, testSession } from '../testFixtures';
import { reduceFlow, startFlow, type ButtonId, type FlowState } from './flow';
import { TEST_WORLD } from '../testFixtures';
import { hudText, resultBanners } from './hud';
import { toKmh } from './speed';

const tap = (state: FlowState, button?: ButtonId): FlowState => reduceFlow(state, { type: 'tap', button });
const CRASH_PIECES = ['curve-down', 'curve-down', 'bump', 'curve-down'] as const;

const riding = (...pieces: PieceKind[]): Extract<FlowState, { screen: 'playing' }> => {
  const state = tap(pieces.reduce<FlowState>(tap, initialFlow), 'ride');
  if (state.screen !== 'playing') throw new Error('expected a ride');
  return state;
};

afterEach(() => {
  setLocale('pl');
});

describe('hudText', () => {
  const flown = riding(...CRASH_PIECES);
  const { ride, crash } = flown.run;
  const at = (elapsed: number): [string, string] => {
    const playback = playbackAt(ride, crash, elapsed);
    return [playback.phase, hudText({ ...flown, elapsed }).speed];
  };

  it('is empty while building', () => {
    expect(hudText(initialFlow)).toMatchObject({ speed: '', count: '0/12', result: undefined });
  });

  it('counts against the budget of the level and lists its three goals while building', () => {
    const hud = hudText(startFlow(testSession(1)));
    expect(hud.count).toBe('0/4');
    expect(hud.goals.map((g) => g.short)).toEqual(['Meta', '1 hop', '300 pkt']);
    expect(hud.goals.map((g) => g.met)).toEqual([false, false, false]);
  });

  it('counts the pieces of the draft against the limit', () => {
    expect(hudText(tap(tap(initialFlow, 'straight'), 'bump')).count).toBe('2/12');
  });

  it('shows the current speed while riding', () => {
    const sample = ride.samples[Math.floor(ride.samples.length / 2)];
    if (!sample) throw new Error('expected samples');
    expect(sample.speed).toBeGreaterThan(1);
    expect(hudText({ ...flown, elapsed: sample.t + 1e-9 })).toEqual({
      speed: `${String(toKmh(sample.speed))} km/h`,
      count: '',
      pieces: flown.draft.pieces.length,
      goals: [],
      result: undefined,
    });
  });

  it('never shows a speed above the top speed of the ride, also during the dismount flight', () => {
    const landed = riding('straight');
    const { samples, topSpeed, time } = landed.run.ride;
    expect(Math.max(...samples.map((s) => s.speed))).toBeGreaterThan(topSpeed);
    const shown = samples.map((s) =>
      Number.parseInt(hudText({ ...landed, elapsed: Math.min(s.t, time) + 1e-9 }).speed),
    );
    expect(Math.max(...shown.filter((n) => !Number.isNaN(n)))).toBeLessThanOrEqual(toKmh(topSpeed));
  });

  it('hides the speed during the crash and its slow motion', () => {
    if (!crash) throw new Error('expected a crash');
    expect(at(ride.time)).toEqual(['crash', '']);
    expect(at(ride.time + crash.crashEnd)).toEqual(['slowmo', '']);
  });

  it('shows the result with the stars and the checklist on the score screen', () => {
    expect(hudText(tap(flown))).toMatchObject({
      speed: '',
      count: '',
      result: { outcome: 'flew-off', outcomeLabel: 'Wywrotka!', score: String(flown.run.score), stars: 0 },
    });
    expect(hudText(tap(flown)).goals.map((g) => g.met)).toEqual([false, false, false]);
  });

  it('marks the goals a finished ride met and counts the stars', () => {
    const done = riding('straight');
    const hud = hudText(tap(done));
    expect(done.run.ride.outcome).toBe('finished');
    expect(hud.result).toMatchObject({ outcomeLabel: 'Meta!', score: String(done.run.score), stars: 1 });
    expect(hud.goals.map((g) => g.met)).toEqual([true, false, false]);
    expect(hud.goals.map((g) => g.sentence)).toEqual(['Dojedź do mety', 'Zrób 1 hop', 'Zdobądź 300 punktów']);
  });

  it('hides the speed once a finished ride ends', () => {
    const done = riding('straight');
    expect(hudText({ ...done, elapsed: done.run.ride.time })).toEqual({
      speed: '',
      count: '',
      pieces: 1,
      goals: [],
      result: undefined,
    });
  });

  it('never gives away the score while riding, nor draws the live speed with the result', () => {
    if (!crash) throw new Error('expected a crash');
    const times = Array.from({ length: 200 }, (_, i) => (i / 199) * (ride.time + 2 * crash.crashEnd));
    expect(times.filter((elapsed) => hudText({ ...flown, elapsed }).result)).toEqual([]);
    expect(hudText(tap(flown)).speed).toBe('');
  });
});

describe('resultBanners', () => {
  const reward = { kind: 'skin', id: 'cap', when: 'complete' } as const;
  const other = { ...TEST_WORLD, id: 'tw2', name: 'Park' };

  it('is empty without a new reward or world', () => {
    expect(resultBanners({ newRewards: [], unlockedWorlds: [] })).toEqual([]);
  });

  it('names the reward first, then the unlocked world', () => {
    expect(resultBanners({ newRewards: [reward], unlockedWorlds: [other] })).toEqual([
      'Nowa nagroda: Czapka z daszkiem',
      'Odblokowano świat: Park',
    ]);
  });

  it('puts several unlocked worlds on one line and falls back to the id of an unknown reward', () => {
    expect(
      resultBanners({ newRewards: [{ ...reward, id: 'cape' }], unlockedWorlds: [other, TEST_WORLD, TEST_WORLD] }),
    ).toEqual(['Nowa nagroda: cape', `Odblokowano świat: Park +2`]);
  });

  it('carries the banners on the result and none while building', () => {
    expect(hudText(initialFlow, ['x']).result).toBeUndefined();
    const done = tap(tap(riding('straight')));
    expect(hudText(done, ['x']).result?.banners).toEqual(['x']);
  });
});

describe('English hud', () => {
  it('words the goals, the outcome and the banners in English', () => {
    setLocale('en');
    const hud = hudText(startFlow(testSession(1)));
    expect(hud.goals.map((g) => g.short)).toEqual(['Finish', '1 hop', '300 pts']);
    expect(hud.goals.map((g) => g.sentence)).toEqual(['Reach the finish', 'Hop once', 'Score 300 points']);
    const reward = { kind: 'skin', id: 'cap', when: 'complete' } as const;
    expect(
      resultBanners({ newRewards: [reward], unlockedWorlds: [{ ...TEST_WORLD, id: 'w2', name: 'Parkowy' }] }),
    ).toEqual(['New reward: Cap', 'World unlocked: Park']);
  });
});
