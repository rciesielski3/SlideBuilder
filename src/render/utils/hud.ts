import { playbackAt, type Goal, type Outcome } from '../../core';
import { STRINGS } from '../strings';
import type { FlowState } from './flow';
import type { GameState } from './game';
import { toKmh } from './speed';

export interface GoalView {
  readonly goal: Goal;
  readonly short: string;
  readonly sentence: string;
  readonly met: boolean;
}

export interface Result {
  readonly outcome: Outcome;
  readonly outcomeLabel: string;
  readonly score: string;
  readonly stars: 0 | 1 | 2 | 3;
  readonly banners: readonly string[];
}

export interface Hud {
  readonly speed: string;
  readonly count: string;
  readonly pieces: number;
  readonly goals: readonly GoalView[];
  readonly result: Result | undefined;
}

const speedOf = (metresPerSecond: number): string => `${String(toKmh(metresPerSecond))} ${STRINGS.speedUnit}`;

const goalViews = (state: FlowState): readonly GoalView[] =>
  state.session.level.stars.map((goal, i) => ({
    goal,
    short: STRINGS.goalShort(goal),
    sentence: STRINGS.goalSentence(goal),
    met: state.screen === 'score' && state.evaluation.goals[i] === true,
  }));

// a level has at most one reward; worlds opened by one result are rare, so one line names the first
export const resultBanners = ({
  newRewards,
  unlockedWorlds,
}: Pick<GameState, 'newRewards' | 'unlockedWorlds'>): string[] => [
  ...newRewards.slice(0, 1).map(STRINGS.rewardBanner),
  ...(unlockedWorlds.length > 0 ? [STRINGS.unlockBanner(unlockedWorlds.map(STRINGS.worldName))] : []),
];

export const hudText = (state: FlowState, banners: readonly string[] = []): Hud => {
  if (state.screen === 'build') {
    const { budget } = state.session.context;
    return {
      speed: '',
      count: STRINGS.pieceCount(state.draft.pieces.length, budget),
      pieces: state.draft.pieces.length,
      goals: goalViews(state),
      result: undefined,
    };
  }
  const { ride, crash, score, params } = state.run;
  if (state.screen === 'score') {
    const result = {
      outcome: ride.outcome,
      outcomeLabel: STRINGS.outcome(ride.outcome),
      score: String(score),
      stars: state.evaluation.stars,
      banners,
    };
    return { speed: '', count: '', pieces: state.draft.pieces.length, goals: goalViews(state), result };
  }
  const playback = playbackAt(ride, crash, state.elapsed, params.gravity);
  const speed = playback.phase === 'ride' ? speedOf(Math.min(playback.rider.speed, ride.topSpeed)) : '';
  return { speed, count: '', pieces: state.draft.pieces.length, goals: [], result: undefined };
};
