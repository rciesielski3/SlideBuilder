import { describe, expect, it } from 'vitest';
import { freshProgress, levelStars, type LevelDef, type PieceKind, type Progress, type WorldDef } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import type { ButtonId, FlowEvent } from './flow';
import {
  exitsLevel,
  leavesWorld,
  opensWorld,
  REWARD_LOCK,
  reduceGame,
  resultButtons,
  resultDialog,
  startLevel,
  type GameState,
} from './game';

const worlds = [TEST_WORLD];
const CRASH = ['curve-down', 'curve-down', 'curve-down', 'curve-down'] as const;
const FELL = ['straight', 'straight', 'straight', 'straight', 'curve-down', 'straight'] as const;

const begin = (
  levelIndex = 0,
  progress: Progress = freshProgress(),
  world: readonly WorldDef[] = worlds,
): GameState => {
  const game = startLevel(world, { worldId: 'tw', levelIndex }, progress);
  if (!game) throw new Error('expected a level');
  return game;
};
const send = (game: GameState, event: FlowEvent, world: readonly WorldDef[] = worlds): GameState =>
  reduceGame(game, event, world);
const tap = (game: GameState, button?: ButtonId, world: readonly WorldDef[] = worlds): GameState =>
  send(game, { type: 'tap', button }, world);
const build = (game: GameState, ...pieces: PieceKind[]): GameState =>
  pieces.reduce<GameState>((state, piece) => tap(state, piece), game);
const ready = (game: GameState): GameState => send(game, { type: 'tick', dt: 1 });
const ridden = (game: GameState, ...pieces: PieceKind[]): GameState => ready(tap(tap(build(game, ...pieces), 'ride')));

describe('startLevel', () => {
  it('opens the build screen of the level with the progress it was given', () => {
    const progress = freshProgress();
    const game = begin(1, progress);
    expect(game.flow).toMatchObject({ screen: 'build', draft: { pieces: [] } });
    expect(game.flow.session.level.id).toBe('t2');
    expect(game.progress).toBe(progress);
    expect(game.newRewards).toEqual([]);
    expect(game.windows).toEqual([]);
  });

  it('refuses a level that does not exist', () => {
    expect(startLevel(worlds, { worldId: 'tw', levelIndex: 9 }, freshProgress())).toBeUndefined();
    expect(startLevel(worlds, { worldId: 'nope', levelIndex: 0 }, freshProgress())).toBeUndefined();
  });
});

describe('recording results', () => {
  it('records the stars and the score once when the result appears, not before and not on later ticks', () => {
    const riding = tap(build(begin(), 'straight'), 'ride');
    expect(riding.progress.levels).toEqual({});
    const result = tap(riding);
    if (result.flow.screen !== 'score') throw new Error('expected the result');
    const { stars } = result.flow.evaluation;
    expect(stars).toBe(1);
    expect(result.progress.levels.t1).toEqual({ stars, bestScore: result.flow.run.score, attempts: 1 });
    const later = ready(result);
    expect(later.progress.levels.t1?.attempts).toBe(1);
  });

  it('records a ride that reached the end on its own as well', () => {
    let game = tap(build(begin(), 'straight'), 'ride');
    for (let i = 0; i < 2000 && game.flow.screen === 'playing'; i++) game = send(game, { type: 'tick', dt: 0.1 });
    expect(game.flow.screen).toBe('score');
    expect(game.progress.levels.t1?.attempts).toBe(1);
  });

  it('gives a ride that did not finish no stars but still counts the attempt', () => {
    const game = ridden(begin(), ...CRASH);
    expect(game.progress.levels.t1).toMatchObject({ stars: 0, attempts: 1 });
  });

  it('counts a second ride after fixing the track and keeps the best stars', () => {
    const first = ridden(begin(), 'straight');
    const fixed = tap(first, 'build');
    expect(fixed.progress).toBe(first.progress);
    const again = ridden(tap(fixed, 'clear'), ...CRASH);
    expect(again.progress.levels.t1).toMatchObject({ stars: 1, attempts: 2 });
  });

  it('does not count a ride that was interrupted with Android back', () => {
    const riding = tap(build(begin(), 'straight'), 'ride');
    const left = send(riding, { type: 'back' });
    expect(left.flow).toMatchObject({ screen: 'build', draft: { pieces: ['straight'] } });
    expect(left.progress).toBe(riding.progress);
    expect(left.progress.levels).toEqual({});
  });

  it('counts one attempt when an interrupted ride is followed by a finished one', () => {
    const interrupted = send(tap(build(begin(), 'straight'), 'ride'), { type: 'back' });
    const result = ready(tap(tap(interrupted, 'ride')));
    expect(result.progress.levels.t1?.attempts).toBe(1);
  });

  it('does not count leaving the result screen', () => {
    const result = ridden(begin(), 'straight');
    for (const event of [
      { type: 'back' },
      { type: 'tap', button: 'levels' },
      { type: 'tap', button: 'build' },
    ] as const) {
      expect(send(result, event).progress).toBe(result.progress);
    }
  });

  it('keeps the new rewards of a result until the result is left', () => {
    const rewarded: WorldDef = {
      ...TEST_WORLD,
      levels: TEST_WORLD.levels.map((l, i) =>
        i === 0 ? { ...l, reward: { kind: 'skin' as const, id: 'cap', when: 'complete' as const } } : l,
      ),
    };
    const game = ridden(begin(0, freshProgress(), [rewarded]), 'straight');
    expect(game.newRewards).toEqual([{ kind: 'skin', id: 'cap', when: 'complete' }]);
    expect(game.progress.rewards).toEqual(['skin:cap']);
    expect(send(game, { type: 'tick', dt: 1 }).newRewards).toEqual(game.newRewards);
    const answered = tap(send(game, { type: 'tick', dt: 1 }), 'later');
    expect(tap(answered, 'build').newRewards).toEqual([]);
  });
});

describe('result buttons', () => {
  it('offers the next level, as the main action, after a clean finish', () => {
    const game = ridden(begin(), 'straight');
    expect(game.flow.screen === 'score' && game.flow.run.ride.dismount?.result).toBe('landed');
    expect(resultButtons(worlds, game)).toEqual(['levels', 'build', 'next']);
  });

  it('hides the next level while it is still locked', () => {
    expect(resultButtons(worlds, ridden(begin(), ...CRASH))).toEqual(['levels', 'build']);
  });

  it('makes Fix track the main action after a fall but still offers an unlocked next level', () => {
    const game = ridden(begin(), ...FELL);
    if (game.flow.screen !== 'score') throw new Error('expected the result');
    expect(game.flow.run.ride).toMatchObject({ outcome: 'finished', dismount: { result: 'fell' } });
    expect(resultButtons(worlds, game)).toEqual(['levels', 'next', 'build']);
  });

  it('offers an already unlocked next level after a wipeout, with Fix track as the main action', () => {
    const progress: Progress = { ...freshProgress(), levels: { t1: { stars: 1, bestScore: 10, attempts: 1 } } };
    expect(resultButtons(worlds, ridden(begin(0, progress), ...CRASH))).toEqual(['levels', 'next', 'build']);
  });

  describe('when every star is a plain finish', () => {
    const [base] = TEST_WORLD.levels;
    if (!base) throw new Error('expected a level');
    const easy = (id: string): LevelDef => ({
      ...base,
      id,
      stars: [{ type: 'finish' }, { type: 'finish' }, { type: 'finish' }],
    });
    const easyWorld: readonly WorldDef[] = [{ ...TEST_WORLD, levels: [easy('e1'), easy('e2')] }];

    it('keeps Next as the main action after a fall at the finish', () => {
      const game = ridden(begin(0, freshProgress(), easyWorld), ...FELL);
      if (game.flow.screen !== 'score') throw new Error('expected the result');
      expect(game.flow.run.ride).toMatchObject({ outcome: 'finished', dismount: { result: 'fell' } });
      expect(game.flow.evaluation.stars).toBe(3);
      expect(resultButtons(easyWorld, game)).toEqual(['levels', 'build', 'next']);
    });

    it('still makes Fix track the main action after a fall below three stars', () => {
      const progress: Progress = { ...freshProgress(), levels: { e1: { stars: 1, bestScore: 1, attempts: 1 } } };
      const game = ridden(begin(0, progress, easyWorld), ...CRASH);
      if (game.flow.screen !== 'score') throw new Error('expected the result');
      expect(game.flow.evaluation.stars).toBeLessThan(3);
      expect(resultButtons(easyWorld, game)).toEqual(['levels', 'next', 'build']);
    });

    it('offers no Next after the last level of the world', () => {
      const game = ridden(begin(1, freshProgress(), easyWorld), ...FELL);
      if (game.flow.screen !== 'score') throw new Error('expected the result');
      expect(game.flow.evaluation.stars).toBe(3);
      expect(resultButtons(easyWorld, game)).toEqual(['levels', 'build']);
    });
  });

  it('offers nothing after the last level of the world, or outside the result screen', () => {
    const progress: Progress = { ...freshProgress(), levels: { t2: { stars: 1, bestScore: 10, attempts: 1 } } };
    expect(resultButtons(worlds, ridden(begin(2, progress), 'straight'))).toEqual(['levels', 'build']);
    expect(resultButtons(worlds, begin())).toEqual([]);
  });
});

describe('Next', () => {
  it('starts the next level with an empty track and the progress so far', () => {
    const result = ridden(begin(), 'straight');
    const next = tap(result, 'next');
    expect(next.flow).toMatchObject({ screen: 'build', draft: { pieces: [] } });
    expect(next.flow.session.level.id).toBe('t2');
    expect(next.progress).toBe(result.progress);
    expect(next.newRewards).toEqual([]);
    expect(next.windows).toEqual([]);
  });

  it('does nothing while the next level is locked, or before the result is ready', () => {
    const locked = ridden(begin(), ...CRASH);
    expect(tap(locked, 'next')).toBe(locked);
    const unready = tap(tap(build(begin(), 'straight'), 'ride'));
    expect(tap(unready, 'next')).toBe(unready);
  });

  it('ignores the button on the build screen', () => {
    const game = build(begin(), 'straight');
    expect(tap(game, 'next')).toBe(game);
  });
});

describe('Next after the last level of a world', () => {
  const second: WorldDef = { ...TEST_WORLD, id: 'tw2', order: 2, unlock: { minStars: 1 } };
  const both = [TEST_WORLD, second];
  const nextTap: FlowEvent = { type: 'tap', button: 'next' };
  const lastResult = (...pieces: PieceKind[]): GameState => {
    const built = pieces.reduce<GameState>((g, piece) => tap(g, piece, both), begin(2, freshProgress(), both));
    const result = send(tap(tap(built, 'ride', both), undefined, both), { type: 'tick', dt: 1 }, both);
    // the window of the opened world is answered first
    return result.windows.length === 0
      ? result
      : send(send(result, { type: 'tick', dt: 1 }, both), { type: 'back' }, both);
  };

  it('offers Next once the last level is passed and a later world exists', () => {
    expect(resultButtons(both, lastResult('straight'))).toEqual(['levels', 'build', 'next']);
  });

  it('hands the tap to the menu instead of starting a level', () => {
    const result = lastResult('straight');
    expect(leavesWorld(both, result, nextTap)).toBe(true);
    expect(tap(result, 'next', both)).toBe(result);
  });

  it('offers nothing after a result without stars', () => {
    const result = lastResult(...CRASH);
    expect(resultButtons(both, result)).toEqual(['levels', 'build']);
    expect(leavesWorld(both, result, nextTap)).toBe(false);
  });

  it('offers nothing in the last world, before the result is ready, or for other buttons', () => {
    expect(leavesWorld(worlds, ridden(begin(2), 'straight'), nextTap)).toBe(false);
    const unready = tap(tap(build(begin(2, freshProgress(), both), 'straight'), 'ride', both), undefined, both);
    expect(leavesWorld(both, unready, nextTap)).toBe(false);
    expect(leavesWorld(both, lastResult('straight'), { type: 'tap', button: 'levels' })).toBe(false);
  });
});

const windowOf = (game: GameState): string | undefined => {
  const window = resultDialog(game)?.window;
  return window?.kind === 'reward' ? window.reward.id : window?.world.id;
};

describe('the new reward window', () => {
  const cap = { kind: 'skin', id: 'cap', when: 'complete' } as const;
  const rewarded: WorldDef = {
    ...TEST_WORLD,
    levels: TEST_WORLD.levels.map((l, i) => (i === 0 ? { ...l, reward: cap } : l)),
  };
  const only = [rewarded];
  const tick = (game: GameState, dt: number): GameState => send(game, { type: 'tick', dt }, only);
  const press = (game: GameState, button?: ButtonId): GameState => tap(game, button, only);
  const result = (progress: Progress = freshProgress()): GameState =>
    tap(tap(build(begin(0, progress, only), 'straight'), 'ride', only), undefined, only);
  // the result is ready and the window is up, but its buttons are still inert
  const shown = (progress?: Progress): GameState => tick(result(progress), 1);
  const live = (progress?: Progress): GameState => tick(shown(progress), REWARD_LOCK);

  it('saves the reward at once but opens the window only when the result is ready', () => {
    const early = result();
    expect(early.progress.rewards).toEqual(['skin:cap']);
    expect(resultDialog(early)).toBeUndefined();
    expect(resultDialog(shown())).toEqual({ window: { kind: 'reward', reward: cap }, active: false });
  });

  it('answers only after the lock, so quick taps after the ride do nothing', () => {
    const game = shown();
    expect(press(game, 'wear')).toBe(game);
    expect(press(game, 'later')).toBe(game);
    expect(send(game, { type: 'back' }, only)).toBe(game);
    const half = tick(game, REWARD_LOCK / 2);
    expect(resultDialog(half)?.active).toBe(false);
    expect(press(half, 'wear')).toBe(half);
    expect(resultDialog(tick(half, REWARD_LOCK))?.active).toBe(true);
  });

  it('keeps the result from acting until the window is answered, back included', () => {
    for (const game of [result(), shown(), live()]) {
      for (const button of ['next', 'levels', 'build'] as const) expect(press(game, button)).toBe(game);
      expect(exitsLevel(game, { type: 'back' })).toBe(false);
      expect(exitsLevel(game, { type: 'tap', button: 'levels' })).toBe(false);
      expect(leavesWorld(only, game, { type: 'tap', button: 'next' })).toBe(false);
    }
  });

  it('ignores back before the result is ready and a tap outside the buttons', () => {
    const early = result();
    expect(send(early, { type: 'back' }, only)).toBe(early);
    const game = live();
    expect(press(game)).toBe(game);
  });

  it('closes on Later and on Back without touching the look, and gives the result its buttons back', () => {
    const closers: ((g: GameState) => GameState)[] = [
      (g): GameState => press(g, 'later'),
      (g): GameState => send(g, { type: 'back' }, only),
    ];
    for (const close of closers) {
      const game = live();
      const closed = close(game);
      expect(resultDialog(closed)).toBeUndefined();
      expect(closed.progress).toBe(game.progress);
      expect(closed.progress.look).toEqual({});
      expect(exitsLevel(closed, { type: 'back' })).toBe(true);
      expect(tap(closed, 'build', only).flow.screen).toBe('build');
    }
  });

  it('wears the thing on Wear it, on top of the stars and the reward of this ride', () => {
    const game = live();
    const worn = press(game, 'wear');
    expect(resultDialog(worn)).toBeUndefined();
    expect(worn.progress.look).toEqual({ head: 'cap' });
    expect(worn.progress.rewards).toEqual(['skin:cap']);
    expect(levelStars(worn.progress, 't1')).toBe(levelStars(game.progress, 't1'));
    expect(levelStars(worn.progress, 't1')).toBeGreaterThan(0);
    expect(worn.progress.levels).toBe(game.progress.levels);
  });

  it('keeps a look chosen earlier through the ride, and the hair colour when it wears a hairstyle', () => {
    const chosen: Progress = { ...freshProgress(), look: { top: 'tshirt', hairColor: 'red' } };
    const worn = press(live(chosen), 'wear');
    expect(worn.progress.look).toEqual({ top: 'tshirt', hairColor: 'red', head: 'cap' });
    expect(levelStars(worn.progress, 't1')).toBeGreaterThan(0);
  });

  it('puts a hairstyle and a top in their own slot', () => {
    const wear = (id: string): Progress['look'] => {
      const world: WorldDef = {
        ...TEST_WORLD,
        levels: TEST_WORLD.levels.map((l, i) =>
          i === 0 ? { ...l, reward: { kind: 'skin' as const, id, when: 'complete' as const } } : l,
        ),
      };
      const built = tap(build(begin(0, freshProgress(), [world]), 'straight'), 'ride', [world]);
      const ready = send(
        send(tap(built, undefined, [world]), { type: 'tick', dt: 1 }, [world]),
        { type: 'tick', dt: 1 },
        [world],
      );
      return send(ready, { type: 'tap', button: 'wear' }, [world]).progress.look;
    };
    expect(wear('hoodie')).toEqual({ top: 'hoodie' });
    expect(wear('ponytail')).toEqual({ hair: 'ponytail' });
  });

  it('opens no window for a reward earned before, and none for the second ride', () => {
    const earned: Progress = { ...freshProgress(), rewards: ['skin:cap'] };
    const game = shown(earned);
    expect(game.newRewards).toEqual([]);
    expect(resultDialog(game)).toBeUndefined();
    expect(press(game, 'build').flow.screen).toBe('build');
    const again = tick(
      tap(tap(build(begin(0, press(live(), 'later').progress, only), 'straight'), 'ride', only), undefined, only),
      1,
    );
    expect(resultDialog(again)).toBeUndefined();
  });

  it('opens no window for a result without the reward or for a thing the game does not know', () => {
    const noStars = tick(tap(tap(build(begin(0, freshProgress(), only), ...CRASH), 'ride', only), undefined, only), 1);
    expect(noStars.newRewards).toEqual([]);
    expect(resultDialog(noStars)).toBeUndefined();
    const unknown: WorldDef = {
      ...TEST_WORLD,
      levels: TEST_WORLD.levels.map((l, i) => (i === 0 ? { ...l, reward: { ...cap, id: 'nothing' } } : l)),
    };
    const game = tick(
      tap(tap(build(begin(0, freshProgress(), [unknown]), 'straight'), 'ride', [unknown]), undefined, [unknown]),
      1,
    );
    expect(game.newRewards).toHaveLength(1);
    expect(resultDialog(game)).toBeUndefined();
  });

  it('ignores Go, which is not one of its buttons', () => {
    const game = live();
    expect(press(game, 'go')).toBe(game);
    expect(opensWorld(game, { type: 'tap', button: 'go' })).toBeUndefined();
  });
});

describe('the new world window', () => {
  const cap = { kind: 'skin', id: 'cap', when: 'complete' } as const;
  const rewarded: WorldDef = {
    ...TEST_WORLD,
    levels: TEST_WORLD.levels.map((l, i) => (i === 0 ? { ...l, reward: cap } : l)),
  };
  // open from the start, so it is never announced, and it is the one after the level's own world
  const open: WorldDef = { ...TEST_WORLD, id: 'open', order: 2, unlock: { minStars: 0 }, levels: [] };
  const third: WorldDef = { ...TEST_WORLD, id: 'third', order: 3, unlock: { minStars: 1 }, levels: [] };
  const fourth: WorldDef = { ...third, id: 'fourth', order: 4 };

  const result = (world: readonly WorldDef[], ...pieces: PieceKind[]): GameState => {
    const built = pieces.reduce<GameState>((g, p) => tap(g, p, world), begin(0, freshProgress(), world));
    return tap(tap(built, 'ride', world), undefined, world);
  };
  const tick = (game: GameState, world: readonly WorldDef[], dt = 1): GameState =>
    send(game, { type: 'tick', dt }, world);
  // the result is ready, then the buttons of the window on screen come alive
  const live = (game: GameState, world: readonly WorldDef[]): GameState => tick(tick(game, world), world);
  const shownFirst = (world: readonly WorldDef[]): GameState => live(result(world, 'straight'), world);
  const only = [TEST_WORLD, open, third];
  const both = [rewarded, open, third];
  const two = [TEST_WORLD, open, third, fourth];

  it('comes up alone when the result opens a world and grants nothing', () => {
    const early = result(only, 'straight');
    expect(resultDialog(early)).toBeUndefined();
    expect(resultDialog(tick(early, only))).toEqual({ window: { kind: 'world', world: third }, active: false });
    expect(resultDialog(live(early, only))?.active).toBe(true);
  });

  it('keeps the same window object while it is up', () => {
    const shown = tick(result(only, 'straight'), only);
    expect(resultDialog(tick(shown, only))?.window).toBe(resultDialog(shown)?.window);
  });

  it('opens no window for a result without stars, or for a world already open', () => {
    const none = live(result(both, ...CRASH), both);
    expect(none.windows).toEqual([]);
    const first = shownFirst(only);
    const again = live(
      tap(tap(build(begin(0, first.progress, only), 'straight'), 'ride', only), undefined, only),
      only,
    );
    expect(resultDialog(again)).toBeUndefined();
  });

  it('keeps the result from acting while a window is queued, Back included', () => {
    for (const game of [result(only, 'straight'), tick(result(only, 'straight'), only), shownFirst(only)]) {
      for (const button of ['next', 'levels', 'build'] as const) expect(tap(game, button, only)).toBe(game);
      expect(exitsLevel(game, { type: 'back' })).toBe(false);
      expect(exitsLevel(game, { type: 'tap', button: 'levels' })).toBe(false);
    }
  });

  it('keeps Next from leaving the world while a window is queued after the last level', () => {
    const built = tap(begin(2, freshProgress(), only), 'straight', only);
    const game = live(tap(tap(built, 'ride', only), undefined, only), only);
    const next: FlowEvent = { type: 'tap', button: 'next' };
    expect(windowOf(game)).toBe('third');
    expect(leavesWorld(only, game, next)).toBe(false);
    expect(leavesWorld(only, send(game, { type: 'back' }, only), next)).toBe(true);
  });

  it.each(['wear', 'later'] as const)('follows the reward window answered with %s', (button) => {
    const first = shownFirst(both);
    expect(windowOf(first)).toBe('cap');
    const next = tap(first, button, both);
    expect(windowOf(next)).toBe('third');
    expect(next.progress.look).toEqual(button === 'wear' ? { head: 'cap' } : {});
  });

  it('takes no tap for its own lock after the reward window, so a double tap stops at it', () => {
    const next = tap(shownFirst(both), 'wear', both);
    expect(resultDialog(next)?.active).toBe(false);
    for (const button of ['later', 'go'] as const) expect(tap(next, button, both)).toBe(next);
    expect(send(next, { type: 'back' }, both)).toBe(next);
    expect(opensWorld(next, { type: 'tap', button: 'go' })).toBeUndefined();
    const half = tick(next, both, REWARD_LOCK / 2);
    expect(resultDialog(half)?.active).toBe(false);
    expect(resultDialog(tick(half, both, REWARD_LOCK / 2))?.active).toBe(true);
  });

  it('does not answer Wear it, which is not one of its buttons', () => {
    const game = shownFirst(only);
    expect(tap(game, 'wear', only)).toBe(game);
  });

  it.each([
    ['Later', { type: 'tap', button: 'later' }],
    ['Back', { type: 'back' }],
  ] as const)('gives the result its buttons back on %s', (_name, event) => {
    const game = shownFirst(only);
    const closed = send(game, event, only);
    expect(closed.windows).toEqual([]);
    expect(closed.progress).toBe(game.progress);
    expect(closed.flow).toBe(game.flow);
    expect(exitsLevel(closed, { type: 'back' })).toBe(true);
  });

  it.each([
    ['Later', { type: 'tap', button: 'later' }],
    ['Back', { type: 'back' }],
  ] as const)('shows one window for each of two worlds opened at once, in data order, on %s', (_name, event) => {
    const game = shownFirst(two);
    expect(windowOf(game)).toBe('third');
    const next = live(send(game, event, two), two);
    expect(windowOf(next)).toBe('fourth');
    expect(send(next, event, two).windows).toEqual([]);
  });

  it('queues the reward and then both worlds, each behind its own lock', () => {
    const all = [rewarded, open, third, fourth];
    let game = shownFirst(all);
    for (const id of ['cap', 'third', 'fourth']) {
      expect(windowOf(game)).toBe(id);
      expect(resultDialog(game)?.active).toBe(true);
      game = tap(game, 'later', all);
      expect(resultDialog(game)?.active ?? false).toBe(false);
      game = tick(game, all);
    }
    expect(game.windows).toEqual([]);
  });

  it('asks for its own world on Go, not the one after the current world, and closes every window', () => {
    const game = shownFirst(two);
    const go: FlowEvent = { type: 'tap', button: 'go' };
    expect(opensWorld(game, go)).toBe('third');
    expect(send(game, go, two).windows).toEqual([]);
  });
});
