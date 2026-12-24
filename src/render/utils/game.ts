import {
  equipSkin,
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
import { CATALOGUE } from '../../content/skins';
import {
  isExit,
  isScoreReady,
  reduceFlow,
  startFlow,
  type ButtonId,
  type FlowEvent,
  type FlowState,
  type LevelSession,
} from './flow';
import { worldAfter } from './menuFlow';

const isWearable = ({ kind, id }: Reward): boolean => kind === 'skin' && CATALOGUE.skins.some((s) => s.id === id);

// without it a tap meant for the result would close the window before the player saw it
export const REWARD_LOCK = 0.5;

export interface RewardPrompt {
  readonly reward: Reward;
  /** Seconds the window has been up, up to REWARD_LOCK. */
  readonly shown: number;
}

export interface GameState {
  readonly flow: FlowState;
  readonly progress: Progress;
  readonly newRewards: readonly Reward[];
  readonly unlockedWorlds: readonly WorldDef[];
  /** The "New reward!" window of this result, until the player answers it. */
  readonly prompt?: RewardPrompt;
}

export interface RewardDialog {
  readonly reward: Reward;
  /** Its buttons answer; before that a tap does nothing. */
  readonly active: boolean;
}

/** The window is up once the result is ready; until it is answered the result takes no input. */
export const rewardDialog = ({ flow, prompt }: GameState): RewardDialog | undefined =>
  prompt && isScoreReady(flow) ? { reward: prompt.reward, active: prompt.shown >= REWARD_LOCK } : undefined;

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
  game.prompt === undefined &&
  game.flow.screen === 'score' &&
  isScoreReady(game.flow) &&
  event.type === 'tap' &&
  event.button === 'next' &&
  endsWorld(worlds, game.flow, game.progress);

// the main action goes last: Next after three stars or a clean finish, Fix track after any other fall
export const resultButtons = (
  worlds: readonly WorldDef[],
  { flow, progress }: GameState,
): readonly ResultButtonId[] => {
  if (flow.screen !== 'score') return [];
  const hasNext = nextLevel(worlds, flow.session.ref, progress) !== undefined || endsWorld(worlds, flow, progress);
  const { ride } = flow.run;
  const fell = ride.outcome !== 'finished' || ride.dismount?.result === 'fell';
  if (!hasNext) return ['levels', 'build'];
  return fell && flow.evaluation.stars < 3 ? ['levels', 'next', 'build'] : ['levels', 'build', 'next'];
};

export const exitsLevel = (game: GameState, event: FlowEvent): boolean =>
  game.prompt === undefined && isExit(game.flow, event);

// Back answers Later; anything but the two buttons does nothing while the window is up or about to be
const answer = (game: GameState, prompt: RewardPrompt, event: FlowEvent, worlds: readonly WorldDef[]): GameState => {
  const { flow } = game;
  if (event.type === 'tick') {
    if (!isScoreReady(flow)) {
      const next = reduceFlow(flow, event);
      return next === flow ? game : { ...game, flow: next };
    }
    return prompt.shown >= REWARD_LOCK
      ? game
      : { ...game, prompt: { ...prompt, shown: Math.min(REWARD_LOCK, prompt.shown + event.dt) } };
  }
  const button = event.type === 'back' ? 'later' : event.type === 'tap' ? event.button : undefined;
  if (!rewardDialog(game)?.active || (button !== 'later' && button !== 'wear')) return game;
  const closed = { flow, progress: game.progress, newRewards: game.newRewards, unlockedWorlds: game.unlockedWorlds };
  if (button === 'later') return closed;
  return { ...closed, progress: equipSkin(game.progress, CATALOGUE, worlds, prompt.reward.id) ?? game.progress };
};

export const reduceGame = (
  game: GameState,
  event: FlowEvent,
  worlds: readonly WorldDef[],
  preparedRun?: DraftRun,
): GameState => {
  const { flow } = game;
  if (game.prompt) return answer(game, game.prompt, event, worlds);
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
    const [granted] = newRewards;
    return {
      flow: next,
      progress,
      newRewards,
      unlockedWorlds: newlyUnlockedWorlds(worlds, game.progress, progress),
      ...(granted && isWearable(granted) && { prompt: { reward: granted, shown: 0 } }),
    };
  }
  const kept = next.screen === 'score';
  return {
    ...game,
    flow: next,
    newRewards: kept ? game.newRewards : [],
    unlockedWorlds: kept ? game.unlockedWorlds : [],
  };
};
