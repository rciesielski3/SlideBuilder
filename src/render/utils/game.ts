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

export type ResultWindow =
  { readonly kind: 'reward'; readonly reward: Reward } | { readonly kind: 'world'; readonly world: WorldDef };

export interface GameState {
  readonly flow: FlowState;
  readonly progress: Progress;
  readonly newRewards: readonly Reward[];
  /** The windows of this result still to be answered; the first is the one up. */
  readonly windows: readonly ResultWindow[];
  /** Seconds the first window has been up, up to REWARD_LOCK. */
  readonly shown: number;
}

export interface ResultDialog {
  readonly window: ResultWindow;
  /** Its buttons answer; before that a tap does nothing. */
  readonly active: boolean;
}

/** The window is up once the result is ready; until all are answered the result takes no input. */
export const resultDialog = ({ flow, windows: [window], shown }: GameState): ResultDialog | undefined =>
  window && isScoreReady(flow) ? { window, active: shown >= REWARD_LOCK } : undefined;

/** The world the window on screen is asked to open. */
export const opensWorld = (game: GameState, event: FlowEvent): string | undefined => {
  const dialog = resultDialog(game);
  return dialog?.active && dialog.window.kind === 'world' && event.type === 'tap' && event.button === 'go'
    ? dialog.window.world.id
    : undefined;
};

export type ResultButtonId = Extract<ButtonId, 'levels' | 'build' | 'next'>;

export const makeSession = (worlds: readonly WorldDef[], ref: LevelRef): LevelSession | undefined => {
  const world = worlds.find((w) => w.id === ref.worldId);
  const level = world?.levels[ref.levelIndex];
  return world && level ? { ref, level, context: levelContext(world, level) } : undefined;
};

export const startLevel = (worlds: readonly WorldDef[], ref: LevelRef, progress: Progress): GameState | undefined => {
  const session = makeSession(worlds, ref);
  return session && { flow: startFlow(session), progress, newRewards: [], windows: [], shown: 0 };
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
  game.windows.length === 0 &&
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
  game.windows.length === 0 && isExit(game.flow, event);

// Back answers Later; anything but the buttons of the window does nothing while one is up or about to be
const answer = (game: GameState, head: ResultWindow, event: FlowEvent, worlds: readonly WorldDef[]): GameState => {
  const { flow, shown } = game;
  if (event.type === 'tick') {
    if (!isScoreReady(flow)) {
      const next = reduceFlow(flow, event);
      return next === flow ? game : { ...game, flow: next };
    }
    return shown >= REWARD_LOCK ? game : { ...game, shown: Math.min(REWARD_LOCK, shown + event.dt) };
  }
  if (!resultDialog(game)?.active) return game;
  if (opensWorld(game, event) !== undefined) return { ...game, windows: [], shown: 0 };
  const button = event.type === 'back' ? 'later' : event.type === 'tap' ? event.button : undefined;
  const worn = button === 'wear' && head.kind === 'reward' ? head.reward : undefined;
  if (button !== 'later' && !worn) return game;
  const closed = { ...game, windows: game.windows.slice(1), shown: 0 };
  return worn ? { ...closed, progress: equipSkin(game.progress, CATALOGUE, worlds, worn.id) ?? game.progress } : closed;
};

export const reduceGame = (
  game: GameState,
  event: FlowEvent,
  worlds: readonly WorldDef[],
  preparedRun?: DraftRun,
): GameState => {
  const { flow } = game;
  const [head] = game.windows;
  if (head) return answer(game, head, event, worlds);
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
    const windows: readonly ResultWindow[] = [
      ...(granted && isWearable(granted) ? [{ kind: 'reward' as const, reward: granted }] : []),
      ...newlyUnlockedWorlds(worlds, game.progress, progress).map((world) => ({ kind: 'world' as const, world })),
    ];
    return { flow: next, progress, newRewards, windows, shown: 0 };
  }
  return { ...game, flow: next, newRewards: next.screen === 'score' ? game.newRewards : [] };
};
