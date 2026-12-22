import {
  newlyUnlockedWorlds,
  levelStars,
  nextLevel,
  recordResult,
  levelContext,
  type DraftRun,
  type LevelRef,
  type Progress,
  type Reward,
  type WorldDef,
} from '../../core';
import {
  isScoreReady,
  reduceFlow,
  startFlow,
  type ButtonId,
  type FlowEvent,
  type FlowState,
  type LevelSession,
} from './flow';
import { worldAfter } from './menuFlow';

export interface GameState {
  readonly flow: FlowState;
  readonly progress: Progress;
  readonly newRewards: readonly Reward[];
  readonly unlockedWorlds: readonly WorldDef[];
}

export type ResultButtonId = Extract<ButtonId, 'levels' | 'build' | 'next'>;

export const makeSession = (worlds: readonly WorldDef[], ref: LevelRef): LevelSession | undefined => {
  const world = worlds.find((w) => w.id === ref.worldId);
  const level = world?.levels[ref.levelIndex];
  return world && level ? { ref, level, context: levelContext(world, level) } : undefined;
};

export const startLevel = (worlds: readonly WorldDef[], ref: LevelRef, progress: Progress): GameState | undefined => {
  const session = makeSession(worlds, ref);
  return session && { flow: startFlow(session), progress, newRewards: [], unlockedWorlds: [] };
};

// the last level of a world leads on to the next world once the level is passed
const endsWorld = (worlds: readonly WorldDef[], flow: FlowState, progress: Progress): boolean => {
  if (flow.screen !== 'score') return false;
  const { ref, level } = flow.session;
  const world = worlds.find((w) => w.id === ref.worldId);
  return (
    world !== undefined &&
    ref.levelIndex === world.levels.length - 1 &&
    levelStars(progress, level.id) >= 1 &&
    worldAfter(worlds, world.id) !== undefined
  );
};

export const leavesWorld = (worlds: readonly WorldDef[], game: GameState, event: FlowEvent): boolean =>
  game.flow.screen === 'score' &&
  isScoreReady(game.flow) &&
  event.type === 'tap' &&
  event.button === 'next' &&
  endsWorld(worlds, game.flow, game.progress);

// the main action goes last: Next after a clean finish, Fix track after any fall
export const resultButtons = (
  worlds: readonly WorldDef[],
  { flow, progress }: GameState,
): readonly ResultButtonId[] => {
  if (flow.screen !== 'score') return [];
  const hasNext = nextLevel(worlds, flow.session.ref, progress) !== undefined || endsWorld(worlds, flow, progress);
  const { ride } = flow.run;
  const fell = ride.outcome !== 'finished' || ride.dismount?.result === 'fell';
  if (!hasNext) return ['levels', 'build'];
  return fell ? ['levels', 'next', 'build'] : ['levels', 'build', 'next'];
};

export const reduceGame = (
  game: GameState,
  event: FlowEvent,
  worlds: readonly WorldDef[],
  preparedRun?: DraftRun,
): GameState => {
  const { flow } = game;
  if (flow.screen === 'score' && isScoreReady(flow) && event.type === 'tap' && event.button === 'next') {
    const ref = nextLevel(worlds, flow.session.ref, game.progress);
    return (ref && startLevel(worlds, ref, game.progress)) ?? game;
  }
  const next = reduceFlow(flow, event, preparedRun);
  if (next === flow) return game;
  if (flow.screen === 'playing' && next.screen === 'score') {
    const { progress, newRewards } = recordResult(
      game.progress,
      next.session.level,
      next.evaluation.stars,
      next.run.score,
    );
    return { flow: next, progress, newRewards, unlockedWorlds: newlyUnlockedWorlds(worlds, game.progress, progress) };
  }
  const kept = next.screen === 'score';
  return {
    ...game,
    flow: next,
    newRewards: kept ? game.newRewards : [],
    unlockedWorlds: kept ? game.unlockedWorlds : [],
  };
};
