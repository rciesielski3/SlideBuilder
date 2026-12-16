import {
  addPiece,
  canRide,
  emptyDraft,
  playbackAt,
  rideDraft,
  undo,
  type DraftRun,
  type PieceKind,
  type TrackDraft,
} from '../../core';

export type ButtonId = PieceKind | 'undo' | 'ride' | 'build';

export type FlowState =
  | { readonly screen: 'build'; readonly draft: TrackDraft }
  | { readonly screen: 'playing'; readonly draft: TrackDraft; readonly run: DraftRun; readonly elapsed: number }
  | { readonly screen: 'score'; readonly draft: TrackDraft; readonly run: DraftRun };

export type FlowEvent =
  { readonly type: 'tap'; readonly button?: ButtonId | undefined } | { readonly type: 'tick'; readonly dt: number };

export const initialFlow: FlowState = { screen: 'build', draft: emptyDraft };

export const isEnabled = (id: ButtonId, draft: TrackDraft): boolean => {
  if (id === 'build') return true;
  if (id === 'ride') return canRide(draft);
  return (id === 'undo' ? undo(draft) : addPiece(draft, id)) !== draft;
};

const play = (draft: TrackDraft, run: DraftRun): FlowState => ({ screen: 'playing', draft, run, elapsed: 0 });

const edit = (state: FlowState, button: ButtonId | undefined): FlowState => {
  const { draft } = state;
  if (button === undefined || button === 'build') return state;
  if (button === 'ride') {
    const run = rideDraft(draft);
    return run ? play(draft, run) : state;
  }
  const next = button === 'undo' ? undo(draft) : addPiece(draft, button);
  return next === draft ? state : { screen: 'build', draft: next };
};

export const reduceFlow = (state: FlowState, event: FlowEvent): FlowState => {
  switch (state.screen) {
    case 'build':
      return event.type === 'tap' ? edit(state, event.button) : state;
    case 'playing': {
      const { draft, run } = state;
      if (event.type === 'tap') return { screen: 'score', draft, run };
      const elapsed = state.elapsed + event.dt;
      return playbackAt(run.ride, run.crash, elapsed).phase === 'done'
        ? { screen: 'score', draft, run }
        : { ...state, elapsed };
    }
    case 'score':
      if (event.type !== 'tap') return state;
      return event.button === 'build' ? { screen: 'build', draft: state.draft } : play(state.draft, state.run);
  }
};
