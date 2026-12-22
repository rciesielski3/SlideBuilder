import type { LevelContext } from './levels/context';
import { simulateRagdoll, type Ragdoll } from './ragdoll';
import { DEFAULT_RIDE, simulateRide, type RideParams, type RideResult } from './ride';
import { scoreRide } from './score';
import { buildTrack, PIECES, TRACK_START, type PieceKind, type TrackNode, type TrackSpec } from './track';

export const MAX_PIECES = 12;

export interface TrackDraft {
  readonly pieces: readonly PieceKind[];
}

export const DEFAULT_CONTEXT: LevelContext = {
  budget: MAX_PIECES,
  pieces: Object.keys(PIECES) as PieceKind[],
  params: DEFAULT_RIDE,
  start: TRACK_START,
};

export interface DraftRun {
  readonly params: RideParams;
  readonly nodes: readonly TrackNode[];
  readonly ride: RideResult;
  readonly crash: Ragdoll | undefined;
  readonly score: number;
}

export const emptyDraft: TrackDraft = { pieces: [] };

const turnsBack = (nodes: readonly TrackNode[]): boolean =>
  nodes.some((node, i) => i > 0 && node.x < (nodes[i - 1]?.x ?? node.x));

export const canAddPiece = (draft: TrackDraft, piece: PieceKind, context: LevelContext = DEFAULT_CONTEXT): boolean =>
  draft.pieces.length < context.budget &&
  context.pieces.includes(piece) &&
  !turnsBack(buildTrack({ ...context.start, pieces: [...draft.pieces, piece] }));

export const addPiece = (draft: TrackDraft, piece: PieceKind, context: LevelContext = DEFAULT_CONTEXT): TrackDraft =>
  canAddPiece(draft, piece, context) ? { pieces: [...draft.pieces, piece] } : draft;

export const undo = (draft: TrackDraft): TrackDraft =>
  draft.pieces.length === 0 ? draft : { pieces: draft.pieces.slice(0, -1) };

export const clear = (draft: TrackDraft): TrackDraft => (draft.pieces.length === 0 ? draft : emptyDraft);

export const canRide = (draft: TrackDraft): boolean => draft.pieces.length > 0;

export const draftSpec = (draft: TrackDraft, context: LevelContext = DEFAULT_CONTEXT): TrackSpec => ({
  ...context.start,
  pieces: draft.pieces,
});

export const rideDraft = (draft: TrackDraft, context: LevelContext = DEFAULT_CONTEXT): DraftRun | undefined => {
  if (!canRide(draft)) return undefined;
  const { params } = context;
  const nodes = buildTrack(draftSpec(draft, context));
  const ride = simulateRide(nodes, params);
  return {
    params,
    nodes,
    ride,
    crash: simulateRagdoll(nodes, ride, undefined, params),
    score: scoreRide(ride, draft.pieces),
  };
};
