import { playbackAt, type Goal, type Outcome } from '../../core';
import { getLocale, type Locale } from '../locale';
import { STRINGS } from '../strings';
import type { FlowState } from './flow';
import type { GameState } from './game';
import { toKmh } from './speed';

export interface GoalView {
  readonly goal: Goal;
  /** The number on the goal pill, empty when the icon says it all. */
  readonly chip: string;
  readonly sentence: string;
  readonly met: boolean;
  /** The star of this goal is held: the best result on the build screen, this ride on the result. */
  readonly earned: boolean;
}

export interface ResultRow {
  readonly label: string;
  readonly met: boolean;
  readonly starred: boolean;
  /** The first goal that still holds back a star. */
  readonly next: boolean;
  readonly bar?: { readonly fraction: number; readonly near: boolean };
}

export interface Result {
  readonly outcome: Outcome;
  readonly outcomeLabel: string;
  readonly score: string;
  readonly stars: 0 | 1 | 2 | 3;
  readonly rows: readonly ResultRow[];
  readonly banners: readonly string[];
}

export interface Hud {
  /** Whole km/h on the dial; undefined where the dial is hidden. */
  readonly speed: number | undefined;
  readonly count: string;
  readonly pieces: number;
  /** All pieces of the budget are placed. */
  readonly full: boolean;
  readonly goals: readonly GoalView[];
  readonly result: Result | undefined;
}

export const STAR_STAGGER_S = 0.25;

/** How many of the `stars` earned have lit up `since` seconds after the finish, one every STAR_STAGGER_S. */
export const starsLit = (since: number, stars: number): number =>
  since < 0 ? 0 : Math.min(stars, Math.floor(since / STAR_STAGGER_S) + 1);

// a finished ride this close to the score goal says how many points are missing instead of the goal
export const NEAR_SCORE = 0.9;

const goalViews = (state: FlowState, bestStars: number): readonly GoalView[] =>
  state.session.level.stars.map((goal, i) => ({
    goal,
    chip: STRINGS.goalChip(goal),
    sentence: STRINGS.goalSentence(goal),
    met: state.screen === 'score' && state.evaluation.goals[i] === true,
    earned: i < (state.screen === 'score' ? state.evaluation.stars : bestStars),
  }));

// the ride asks for the pills every frame, and they only change when a star lights up
export interface GoalMemo {
  last?: { session: FlowState['session']; locale: Locale; lit: number; views: readonly GoalView[] };
}

const ridingGoals = (state: FlowState, lit: number, memo: GoalMemo): readonly GoalView[] => {
  const locale = getLocale();
  const { last } = memo;
  if (last?.session === state.session && last.locale === locale && last.lit === lit) return last.views;
  const views = goalViews(state, lit);
  memo.last = { session: state.session, locale, lit, views };
  return views;
};

const resultRows = (state: Extract<FlowState, { screen: 'score' }>): readonly ResultRow[] => {
  const { evaluation, run } = state;
  const finished = run.ride.outcome === 'finished';
  return state.session.level.stars.map((goal, i) => {
    const met = evaluation.goals[i] === true;
    const row = { met, starred: i < evaluation.stars, next: i === evaluation.stars };
    if (goal.type !== 'minScore' || met) return { ...row, label: STRINGS.goalSentence(goal) };
    const fraction = Math.min(1, Math.max(0, run.score / goal.value));
    const near = finished && fraction > NEAR_SCORE;
    const label = near ? STRINGS.pointsMissing(goal.value - run.score) : STRINGS.scoreTarget(goal.value);
    return { ...row, label, bar: { fraction, near } };
  });
};

// a level has at most one reward; worlds opened by one result are rare, so one line names the first
export const resultBanners = ({
  newRewards,
  unlockedWorlds,
}: Pick<GameState, 'newRewards' | 'unlockedWorlds'>): string[] => [
  ...newRewards.slice(0, 1).map(STRINGS.rewardBanner),
  ...(unlockedWorlds.length > 0 ? [STRINGS.unlockBanner(unlockedWorlds.map(STRINGS.worldName))] : []),
];

/** `lit` is how many stars of this ride have lit up so far; the build screen shows the best result instead. */
export const hudText = (
  state: FlowState,
  banners: readonly string[] = [],
  bestStars = 0,
  lit = 0,
  memo: GoalMemo = {},
): Hud => {
  const pieces = state.draft.pieces.length;
  const full = pieces >= state.session.context.budget;
  if (state.screen === 'build') {
    const { budget } = state.session.context;
    return {
      speed: undefined,
      count: STRINGS.pieceCount(pieces, budget),
      pieces,
      full,
      goals: goalViews(state, bestStars),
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
      rows: resultRows(state),
      banners,
    };
    return { speed: undefined, count: '', pieces, full, goals: goalViews(state, bestStars), result };
  }
  const playback = playbackAt(ride, crash, state.elapsed, params.gravity);
  const speed = playback.phase === 'ride' ? toKmh(Math.min(playback.rider.speed, ride.topSpeed)) : undefined;
  return { speed, count: '', pieces, full, goals: ridingGoals(state, lit, memo), result: undefined };
};
