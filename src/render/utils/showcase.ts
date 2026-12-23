import { buildTrack, TRACK_START, type PieceKind, type TrackNode } from '../../core';

// the slide the menus show off: on the home screen and in the world cards, as in the mockups
export const SHOWCASE_PIECES: readonly PieceKind[] = ['curve-down', 'bump', 'curve-up'];

export const SHOWCASE_NODES: readonly TrackNode[] = buildTrack({ ...TRACK_START, pieces: SHOWCASE_PIECES });
