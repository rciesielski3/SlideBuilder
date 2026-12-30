import {
  addPiece,
  canAddPiece,
  canRide,
  clear,
  DEFAULT_CONTEXT,
  evaluateStars,
  needsRagdoll,
  playbackAt,
  rideDraft,
  undo,
  type DraftRun,
  type LevelContext,
  type LevelDef,
  type LevelRef,
  type PieceKind,
  type StarEvaluation,
  type TrackDraft,
} from '../../core';

// without it the second tap of a double tap that skipped the ride would start the next one
export const SCORE_DWELL = 0.5;

// keeps the standing rider and the dismount cue on screen before the score card covers them
export const DISMOUNT_LINGER = 0.8;

// clearing fewer pieces than this is cheap to redo, so it skips the confirmation
export const CONFIRM_CLEAR_PIECES = 3;

export type ButtonId =
  | PieceKind
  | 'undo'
  | 'clear'
  | 'confirm'
  | 'cancel'
  | 'ride'
  | 'build'
  | 'levels'
  | 'next'
  | 'back'
  | 'later'
  | 'wear'
  | 'go';

export interface LevelSession {
  readonly ref: LevelRef;
  readonly level: LevelDef;
  readonly context: LevelContext;
}

export type FlowState =
  | {
      readonly screen: 'build';
      readonly session: LevelSession;
      readonly draft: TrackDraft;
      readonly confirmingClear?: true;
    }
  | {
      readonly screen: 'playing';
      readonly session: LevelSession;
      readonly draft: TrackDraft;
      readonly run: DraftRun;
      readonly elapsed: number;
      readonly crashFailed?: true;
    }
  | {
      readonly screen: 'score';
      readonly session: LevelSession;
      readonly draft: TrackDraft;
      readonly run: DraftRun;
      readonly shown: number;
      readonly evaluation: StarEvaluation;
    };

export type FlowEvent =
  | { readonly type: 'tap'; readonly button?: ButtonId | undefined }
  | { readonly type: 'tick'; readonly dt: number }
  | { readonly type: 'crashFailed' }
  | { readonly type: 'back' };

export const startFlow = (session: LevelSession): FlowState => ({ screen: 'build', session, draft: { pieces: [] } });

export const isEnabled = (id: ButtonId, draft: TrackDraft, context: LevelContext = DEFAULT_CONTEXT): boolean => {
  if (
    id === 'build' ||
    id === 'levels' ||
    id === 'next' ||
    id === 'confirm' ||
    id === 'cancel' ||
    id === 'back' ||
    id === 'later' ||
    id === 'wear' ||
    id === 'go'
  ) {
    return true;
  }
  if (id === 'ride') return canRide(draft);
  if (id === 'clear') return clear(draft) !== draft;
  return id === 'undo' ? undo(draft) !== draft : canAddPiece(draft, id, context);
};

const play = ({ session, draft }: { session: LevelSession; draft: TrackDraft }, run: DraftRun): FlowState => ({
  screen: 'playing',
  session,
  draft,
  run,
  elapsed: 0,
});

const showScore = (
  { session, draft }: { session: LevelSession; draft: TrackDraft },
  run: DraftRun,
): Extract<FlowState, { screen: 'score' }> => ({
  screen: 'score',
  session,
  draft,
  run,
  shown: 0,
  evaluation: evaluateStars(session.level, run.ride, run.score),
});

// where Android back and the Levels button return to; the level select screen takes this over
export const leaveLevel = ({ session, draft }: { session: LevelSession; draft: TrackDraft }): FlowState => ({
  screen: 'build',
  session,
  draft,
});

// the back button on the build screen does what Android back does there
export const buttonEvent = (button: ButtonId | undefined): FlowEvent =>
  button === 'back' ? { type: 'back' } : { type: 'tap', button };

export const isScoreReady = (state: FlowState): boolean => state.screen === 'score' && state.shown >= SCORE_DWELL;

export const isExit = (state: FlowState, event: FlowEvent): boolean =>
  event.type === 'back'
    ? state.screen !== 'build' || state.confirmingClear !== true
    : state.screen === 'score' && isScoreReady(state) && event.type === 'tap' && event.button === 'levels';

const confirmClear = (state: Extract<FlowState, { screen: 'build' }>, button: ButtonId | undefined): FlowState => {
  if (button === 'confirm') return { screen: 'build', session: state.session, draft: clear(state.draft) };
  return button === 'cancel' ? leaveLevel(state) : state;
};

const edit = (
  state: Extract<FlowState, { screen: 'build' }>,
  button: ButtonId | undefined,
  preparedRun?: DraftRun,
): FlowState => {
  const { draft, session } = state;
  if (state.confirmingClear) return confirmClear(state, button);
  if (
    button === undefined ||
    button === 'build' ||
    button === 'levels' ||
    button === 'next' ||
    button === 'confirm' ||
    button === 'cancel' ||
    button === 'back' ||
    button === 'later' ||
    button === 'wear' ||
    button === 'go'
  ) {
    return state;
  }
  if (button === 'clear') {
    if (!isEnabled(button, draft)) return state;
    return draft.pieces.length >= CONFIRM_CLEAR_PIECES
      ? { screen: 'build', session, draft, confirmingClear: true }
      : { screen: 'build', session, draft: clear(draft) };
  }
  if (button === 'ride') {
    const run = preparedRun ?? rideDraft(draft, session.context);
    return run ? play(state, run) : state;
  }
  const next = button === 'undo' ? undo(draft) : addPiece(draft, button, session.context);
  return next === draft ? state : { screen: 'build', session, draft: next };
};

export const reduceFlow = (state: FlowState, event: FlowEvent, preparedRun?: DraftRun): FlowState => {
  switch (state.screen) {
    case 'build':
      if (event.type === 'back') return state.confirmingClear ? leaveLevel(state) : state;
      return event.type === 'tap' ? edit(state, event.button, preparedRun) : state;
    case 'playing': {
      const { run } = state;
      if (event.type === 'back') return leaveLevel(state);
      if (event.type === 'crashFailed') return { ...state, crashFailed: true };
      if (event.type === 'tap') return showScore(state, run);
      const elapsed = state.elapsed + event.dt;
      if (state.crashFailed && elapsed >= run.ride.time) return showScore(state, run);
      if (needsRagdoll(run.ride) && run.crash === undefined && !state.crashFailed) {
        return { ...state, elapsed: Math.min(elapsed, run.ride.time) };
      }
      const lingers = run.ride.dismount?.result === 'landed' ? DISMOUNT_LINGER : 0;
      const done =
        playbackAt(run.ride, run.crash, elapsed, run.params.gravity).phase === 'done' &&
        elapsed >= run.ride.time + lingers;
      return done ? showScore(state, run) : { ...state, elapsed };
    }
    case 'score':
      if (event.type === 'crashFailed') return state;
      if (event.type === 'back') return leaveLevel(state);
      if (event.type === 'tick') return isScoreReady(state) ? state : { ...state, shown: state.shown + event.dt };
      return isScoreReady(state) && (event.button === 'build' || event.button === 'levels') ? leaveLevel(state) : state;
  }
};
