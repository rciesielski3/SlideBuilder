import { buildTrack, canRide, draftSpec, scoreRide, simulateRide, type DraftRun, type TrackDraft } from '../../core';

export const prepareRide = (draft: TrackDraft): DraftRun | undefined => {
  if (!canRide(draft)) return undefined;
  const nodes = buildTrack(draftSpec(draft));
  const ride = simulateRide(nodes);
  return { nodes, ride, crash: undefined, score: scoreRide(ride, draft.pieces) };
};
