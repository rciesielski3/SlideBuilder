import { simulateRagdoll, type Ragdoll } from './ragdoll';
import { simulateRide, type RideResult } from './ride';
import { scoreRide } from './score';
import { buildTrack, TRACK_START, type PieceKind, type TrackNode, type TrackSpec } from './track';

export const MAX_PIECES = 12;

export interface TrackDraft {
  readonly pieces: readonly PieceKind[];
}

export interface DraftRun {
  readonly nodes: readonly TrackNode[];
  readonly ride: RideResult;
  readonly crash: Ragdoll | undefined;
  readonly score: number;
}

export const emptyDraft: TrackDraft = { pieces: [] };

export const addPiece = (draft: TrackDraft, piece: PieceKind): TrackDraft =>
  draft.pieces.length >= MAX_PIECES ? draft : { pieces: [...draft.pieces, piece] };

export const undo = (draft: TrackDraft): TrackDraft =>
  draft.pieces.length === 0 ? draft : { pieces: draft.pieces.slice(0, -1) };

export const clear = (draft: TrackDraft): TrackDraft => (draft.pieces.length === 0 ? draft : emptyDraft);

export const canRide = (draft: TrackDraft): boolean => draft.pieces.length > 0;

export const draftSpec = (draft: TrackDraft): TrackSpec => ({ ...TRACK_START, pieces: draft.pieces });

export const rideDraft = (draft: TrackDraft): DraftRun | undefined => {
  if (!canRide(draft)) return undefined;
  const nodes = buildTrack(draftSpec(draft));
  const ride = simulateRide(nodes);
  return { nodes, ride, crash: simulateRagdoll(nodes, ride), score: scoreRide(ride, draft.pieces) };
};
