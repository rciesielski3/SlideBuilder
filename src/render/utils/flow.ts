import {
  addPiece,
  canAddPiece,
  canRide,
  clear,
  emptyDraft,
  needsRagdoll,
  playbackAt,
  rideDraft,
  undo,
  type DraftRun,
  type PieceKind,
  type TrackDraft,
} from '../../core';

// without it the second tap of a double tap that skipped the ride would start the next one
export const SCORE_DWELL = 0.5;

// keeps the standing rider and the dismount cue on screen before the score card covers them
export const DISMOUNT_LINGER = 0.8;

// clearing fewer pieces than this is cheap to redo, so it skips the confirmation
export const CONFIRM_CLEAR_PIECES = 3;

export type ButtonId = PieceKind | 'undo' | 'clear' | 'confirm' | 'cancel' | 'ride' | 'build' | 'replay';

export type FlowState =
  | { readonly screen: 'build'; readonly draft: TrackDraft; readonly confirmingClear?: true }
  | {
      readonly screen: 'playing';
      readonly draft: TrackDraft;
      readonly run: DraftRun;
      readonly elapsed: number;
      readonly crashFailed?: true;
    }
  | { readonly screen: 'score'; readonly draft: TrackDraft; readonly run: DraftRun; readonly shown: number };

export type FlowEvent =
  | { readonly type: 'tap'; readonly button?: ButtonId | undefined }
  | { readonly type: 'tick'; readonly dt: number }
  | { readonly type: 'crashFailed' }
  | { readonly type: 'back' };

export const initialFlow: FlowState = { screen: 'build', draft: emptyDraft };

export const isEnabled = (id: ButtonId, draft: TrackDraft): boolean => {
  if (id === 'build' || id === 'replay' || id === 'confirm' || id === 'cancel') return true;
  if (id === 'ride') return canRide(draft);
  if (id === 'clear') return clear(draft) !== draft;
  return id === 'undo' ? undo(draft) !== draft : canAddPiece(draft, id);
};

const play = (draft: TrackDraft, run: DraftRun): FlowState => ({ screen: 'playing', draft, run, elapsed: 0 });

const showScore = (draft: TrackDraft, run: DraftRun): FlowState => ({ screen: 'score', draft, run, shown: 0 });

export const isScoreReady = (state: FlowState): boolean => state.screen === 'score' && state.shown >= SCORE_DWELL;

const confirmClear = (state: Extract<FlowState, { screen: 'build' }>, button: ButtonId | undefined): FlowState => {
  if (button === 'confirm') return { screen: 'build', draft: clear(state.draft) };
  return button === 'cancel' ? { screen: 'build', draft: state.draft } : state;
};

const edit = (
  state: Extract<FlowState, { screen: 'build' }>,
  button: ButtonId | undefined,
  preparedRun?: DraftRun,
): FlowState => {
  const { draft } = state;
  if (state.confirmingClear) return confirmClear(state, button);
  if (
    button === undefined ||
    button === 'build' ||
    button === 'replay' ||
    button === 'confirm' ||
    button === 'cancel'
  ) {
    return state;
  }
  if (button === 'clear') {
    if (!isEnabled(button, draft)) return state;
    return draft.pieces.length >= CONFIRM_CLEAR_PIECES
      ? { screen: 'build', draft, confirmingClear: true }
      : { screen: 'build', draft: clear(draft) };
  }
  if (button === 'ride') {
    const run = preparedRun ?? rideDraft(draft);
    return run ? play(draft, run) : state;
  }
  const next = button === 'undo' ? undo(draft) : addPiece(draft, button);
  return next === draft ? state : { screen: 'build', draft: next };
};

export const reduceFlow = (state: FlowState, event: FlowEvent, preparedRun?: DraftRun): FlowState => {
  switch (state.screen) {
    case 'build':
      if (event.type === 'back') return state.confirmingClear ? { screen: 'build', draft: state.draft } : state;
      return event.type === 'tap' ? edit(state, event.button, preparedRun) : state;
    case 'playing': {
      const { draft, run } = state;
      if (event.type === 'back') return state;
      if (event.type === 'crashFailed') return { ...state, crashFailed: true };
      if (event.type === 'tap') return showScore(draft, run);
      const elapsed = state.elapsed + event.dt;
      if (state.crashFailed && elapsed >= run.ride.time) return showScore(draft, run);
      if (needsRagdoll(run.ride) && run.crash === undefined && !state.crashFailed) {
        return { ...state, elapsed: Math.min(elapsed, run.ride.time) };
      }
      const lingers = run.ride.dismount?.result === 'landed' ? DISMOUNT_LINGER : 0;
      const done =
        playbackAt(run.ride, run.crash, elapsed, run.params.gravity).phase === 'done' &&
        elapsed >= run.ride.time + lingers;
      return done ? showScore(draft, run) : { ...state, elapsed };
    }
    case 'score':
      if (event.type === 'crashFailed' || event.type === 'back') return state;
      if (event.type === 'tick') return isScoreReady(state) ? state : { ...state, shown: state.shown + event.dt };
      if (!isScoreReady(state)) return state;
      return event.button === 'build' ? { screen: 'build', draft: state.draft } : play(state.draft, state.run);
  }
};
