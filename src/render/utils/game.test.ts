import { describe, expect, it } from 'vitest';
import { freshProgress, type PieceKind, type Progress, type WorldDef } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import type { ButtonId, FlowEvent } from './flow';
import { leavesWorld, reduceGame, resultButtons, startLevel, type GameState } from './game';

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
    expect(game.unlockedWorlds).toEqual([]);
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
    expect(tap(game, 'build').newRewards).toEqual([]);
  });

  describe('world unlocks', () => {
    const second: WorldDef = { ...TEST_WORLD, id: 'tw2', order: 2, unlock: { minStars: 1 }, levels: [] };
    const both = [TEST_WORLD, second];
    const rode = (progress: Progress, ...pieces: PieceKind[]): GameState => {
      const built = pieces.reduce<GameState>((g, piece) => tap(g, piece, both), begin(0, progress, both));
      return send(tap(tap(built, 'ride', both), undefined, both), { type: 'tick', dt: 1 }, both);
    };

    it('names the worlds this result opened, until the result is left', () => {
      const game = rode(freshProgress(), 'straight');
      expect(game.unlockedWorlds).toEqual([second]);
      expect(send(game, { type: 'tick', dt: 1 }, both).unlockedWorlds).toEqual([second]);
      expect(tap(game, 'build', both).unlockedWorlds).toEqual([]);
    });

    it('does not announce a world again on a replay', () => {
      const first = rode(freshProgress(), 'straight');
      const replay = rode(first.progress, 'straight');
      expect(replay.unlockedWorlds).toEqual([]);
    });

    it('announces nothing for a result without stars', () => {
      const game = rode(freshProgress(), ...CRASH);
      expect(game.flow.screen === 'score' && game.flow.evaluation.stars).toBe(0);
      expect(game.unlockedWorlds).toEqual([]);
    });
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
    expect(next.unlockedWorlds).toEqual([]);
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
    return send(tap(tap(built, 'ride', both), undefined, both), { type: 'tick', dt: 1 }, both);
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
