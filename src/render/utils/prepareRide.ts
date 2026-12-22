import {
  buildTrack,
  canRide,
  draftSpec,
  scoreRide,
  simulateRide,
  type DraftRun,
  type LevelContext,
  type TrackDraft,
} from '../../core';

export const prepareRide = (draft: TrackDraft, context: LevelContext): DraftRun | undefined => {
  if (!canRide(draft)) return undefined;
  const nodes = buildTrack(draftSpec(draft, context));
  const { params } = context;
  const ride = simulateRide(nodes, params);
  return { params, nodes, ride, crash: undefined, score: scoreRide(ride, draft.pieces) };
};
