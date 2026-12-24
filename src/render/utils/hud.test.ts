import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../locale';
import { playbackAt, type PieceKind } from '../../core';
import { initialFlow, testSession } from '../testFixtures';
import { reduceFlow, startFlow, type ButtonId, type FlowState } from './flow';
import { TEST_WORLD } from '../testFixtures';
import { hudText, resultBanners, type GoalMemo, STAR_STAGGER_S, starsLit } from './hud';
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
  const at = (elapsed: number): [string, number | undefined] => {
    const playback = playbackAt(ride, crash, elapsed);
    return [playback.phase, hudText({ ...flown, elapsed }).speed];
  };

  it('is empty while building', () => {
    expect(hudText(initialFlow)).toMatchObject({ speed: undefined, count: '0/12', result: undefined });
  });

  it('counts against the budget of the level and lists its three goals while building', () => {
    const hud = hudText(startFlow(testSession(1)));
    expect(hud.count).toBe('0/4');
    expect(hud.goals.map((g) => g.chip)).toEqual(['', '×1', '300']);
    expect(hud.goals.map((g) => g.met)).toEqual([false, false, false]);
  });

  it('counts the pieces of the draft against the limit', () => {
    expect(hudText(tap(tap(initialFlow, 'straight'), 'bump')).count).toBe('2/12');
  });

  it('shows the current speed while riding', () => {
    const sample = ride.samples[Math.floor(ride.samples.length / 2)];
    if (!sample) throw new Error('expected samples');
    expect(sample.speed).toBeGreaterThan(1);
    expect(hudText({ ...flown, elapsed: sample.t + 1e-9 })).toMatchObject({
      speed: toKmh(sample.speed),
      count: '',
      pieces: flown.draft.pieces.length,
      full: false,
      result: undefined,
    });
  });

  it('never shows a speed above the top speed of the ride, also during the dismount flight', () => {
    const landed = riding('straight');
    const { samples, topSpeed, time } = landed.run.ride;
    expect(Math.max(...samples.map((s) => s.speed))).toBeGreaterThan(topSpeed);
    const shown = samples.map((s) => hudText({ ...landed, elapsed: Math.min(s.t, time) + 1e-9 }).speed);
    expect(Math.max(...shown.filter((n) => n !== undefined))).toBeLessThanOrEqual(toKmh(topSpeed));
  });

  it('hides the speed during the crash and its slow motion', () => {
    if (!crash) throw new Error('expected a crash');
    expect(at(ride.time)).toEqual(['crash', undefined]);
    expect(at(ride.time + crash.crashEnd)).toEqual(['slowmo', undefined]);
  });

  it('shows the result with the stars and the checklist on the score screen', () => {
    expect(hudText(tap(flown))).toMatchObject({
      speed: undefined,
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
    expect(hudText({ ...done, elapsed: done.run.ride.time })).toMatchObject({
      speed: undefined,
      count: '',
      pieces: 1,
      full: false,
      result: undefined,
    });
  });

  it('shows the goals as empty stars at the start of the ride and lights as many as it is told', () => {
    const start = hudText(flown);
    expect(start.goals.map((g) => g.chip)).toEqual(['', '×1', '300']);
    expect(start.goals.map((g) => g.earned)).toEqual([false, false, false]);
    expect(hudText(flown, [], 3, 2).goals.map((g) => g.earned)).toEqual([true, true, false]);
  });

  it('never gives away the score while riding, nor draws the live speed with the result', () => {
    if (!crash) throw new Error('expected a crash');
    const times = Array.from({ length: 200 }, (_, i) => (i / 199) * (ride.time + 2 * crash.crashEnd));
    expect(times.filter((elapsed) => hudText({ ...flown, elapsed }).result)).toEqual([]);
    expect(hudText(tap(flown)).speed).toBeUndefined();
  });
});

describe('result rows', () => {
  type Scored = Extract<FlowState, { screen: 'score' }>;
  const done = tap(riding('straight'));
  if (done.screen !== 'score') throw new Error('expected a result');
  const withGoals = (
    stars: Scored['session']['level']['stars'],
    goals: readonly boolean[],
    earned: 0 | 1 | 2 | 3,
    score = done.run.score,
    outcome = done.run.ride.outcome,
  ): Scored => ({
    ...done,
    session: { ...done.session, level: { ...done.session.level, stars } },
    evaluation: { ...done.evaluation, goals, stars: earned },
    run: { ...done.run, score, ride: { ...done.run.ride, outcome } },
  });
  const THREE = [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minHops', value: 1 }] as const;

  it('stars only the leading met goals and marks the first goal that holds back a star as next', () => {
    const rows = hudText(withGoals([...THREE], [true, false, true], 1)).result?.rows ?? [];
    expect(rows.map((r) => r.met)).toEqual([true, false, true]);
    expect(rows.map((r) => r.starred)).toEqual([true, false, false]);
    expect(rows.map((r) => r.next)).toEqual([false, true, false]);
  });

  it('marks only the first of several unmet goals as next, even when it is the first goal', () => {
    const rows = hudText(withGoals([...THREE], [false, false, true], 0)).result?.rows ?? [];
    expect(rows.map((r) => r.next)).toEqual([true, false, false]);
    expect(rows.map((r) => r.starred)).toEqual([false, false, false]);
    const later = hudText(withGoals([...THREE], [true, false, false], 1)).result?.rows ?? [];
    expect(later.map((r) => r.next)).toEqual([false, true, false]);
  });

  it('marks no goal as next once all three stars are in', () => {
    const rows = hudText(withGoals([...THREE], [true, true, true], 3)).result?.rows ?? [];
    expect(rows.map((r) => r.next)).toEqual([false, false, false]);
  });

  it('says how many points are missing with a bar when a finished ride is close to the score goal', () => {
    const goals = [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minScore', value: 300 }] as const;
    const close = hudText(withGoals([...goals], [true, true, false], 2, 280)).result?.rows[2];
    expect(close).toMatchObject({ label: 'Brakuje 20 punktów', bar: { near: true } });
    expect(close?.bar?.fraction).toBeCloseTo(280 / 300);
    setLocale('en');
    expect(hudText(withGoals([...goals], [true, true, false], 2, 299)).result?.rows[2]?.label).toBe('1 point to go');
  });

  it('names the score to reach above a plain bar when the score is far off or the ride did not finish', () => {
    const goals = [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minScore', value: 300 }] as const;
    const far = hudText(withGoals([...goals], [true, true, false], 2, 150)).result?.rows[2];
    expect(far).toMatchObject({ label: 'Zdobądź 300', bar: { fraction: 0.5, near: false } });
    const crashed = hudText(withGoals([...goals], [false, false, false], 0, 290, 'flew-off')).result?.rows[2];
    expect(crashed).toMatchObject({ label: 'Zdobądź 300', bar: { near: false } });
  });

  it('gives a met score goal its sentence and no bar', () => {
    const goals = [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minScore', value: 300 }] as const;
    const met = hudText(withGoals([...goals], [true, true, true], 3, 320)).result?.rows[2];
    expect(met).toEqual({ label: 'Zdobądź 300 punktów', met: true, starred: true, next: false });
  });
});

describe('goal pills', () => {
  it('lights the pills of the best result on the build screen and of this ride on the result', () => {
    expect(hudText(startFlow(testSession(1)), [], 2).goals.map((g) => g.earned)).toEqual([true, true, false]);
    expect(hudText(startFlow(testSession(1))).goals.map((g) => g.earned)).toEqual([false, false, false]);
    expect(hudText(tap(riding('straight')), [], 3).goals.map((g) => g.earned)).toEqual([true, false, false]);
  });

  it('fills the counter once the budget is used up', () => {
    const session = testSession(1);
    const full = (['straight', 'straight', 'straight', 'straight'] as const).reduce<FlowState>(tap, startFlow(session));
    expect(hudText(full)).toMatchObject({ count: '4/4', full: true });
    expect(hudText(startFlow(session)).full).toBe(false);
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
    expect(hud.goals.map((g) => g.chip)).toEqual(['', '×1', '300']);
    expect(hud.goals.map((g) => g.sentence)).toEqual(['Reach the finish', 'Hop once', 'Score 300 points']);
    const reward = { kind: 'skin', id: 'cap', when: 'complete' } as const;
    expect(
      resultBanners({ newRewards: [reward], unlockedWorlds: [{ ...TEST_WORLD, id: 'w2', name: 'Parkowy' }] }),
    ).toEqual(['New reward: Cap', 'World unlocked: Park']);
  });
});

describe('starsLit', () => {
  it('lights nothing before the finish', () => {
    expect(starsLit(-0.1, 3)).toBe(0);
  });

  it('lights the earned stars one after another, one every stagger step, starting at the finish', () => {
    expect([0, 0.5, 1, 2].map((n) => starsLit(n * STAR_STAGGER_S, 3))).toEqual([1, 1, 2, 3]);
  });

  it('lights the stars a quarter of a second apart', () => {
    expect(STAR_STAGGER_S).toBe(0.25);
    expect([0.24, 0.26, 0.49, 0.51].map((since) => starsLit(since, 3))).toEqual([1, 2, 2, 3]);
  });

  it('never lights more stars than were earned', () => {
    expect(starsLit(10, 2)).toBe(2);
    expect(starsLit(10, 0)).toBe(0);
  });
});

describe('goal views while riding', () => {
  const flown = riding(...CRASH_PIECES);

  it('reuses the views of a memo until a star lights up, and shares nothing between memos', () => {
    const memo: GoalMemo = {};
    const first = hudText(flown, [], 0, 0, memo).goals;
    expect(hudText({ ...flown, elapsed: 0.5 }, [], 0, 0, memo).goals).toBe(first);
    expect(hudText(flown, [], 0, 1, memo).goals).not.toBe(first);
    expect(hudText(flown, [], 0, 0, {}).goals).not.toBe(first);
    expect(hudText(flown).goals).not.toBe(hudText(flown).goals);
  });
});
