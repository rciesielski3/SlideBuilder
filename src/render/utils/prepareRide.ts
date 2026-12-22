import {
  buildTrack,
  canRide,
  DEFAULT_CONTEXT,
  draftSpec,
  scoreRide,
  simulateRide,
  type DraftRun,
  type TrackDraft,
} from '../../core';

export const prepareRide = (draft: TrackDraft): DraftRun | undefined => {
  if (!canRide(draft)) return undefined;
  const nodes = buildTrack(draftSpec(draft));
  const { params } = DEFAULT_CONTEXT;
  const ride = simulateRide(nodes, params);
  return { params, nodes, ride, crash: undefined, score: scoreRide(ride, draft.pieces) };
};
