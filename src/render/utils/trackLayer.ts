import { PIECES, type PieceKind, type TrackNode } from '../../core';

export interface TrackKey {
  readonly nodes: readonly TrackNode[];
  readonly scale: number;
  readonly ratio: number;
  readonly themeId: string;
}

/** The track image depends on the node list and the zoom only; panning the camera just moves it. */
export const trackStale = (built: TrackKey | undefined, next: TrackKey): boolean =>
  built?.nodes !== next.nodes ||
  built.scale !== next.scale ||
  built.ratio !== next.ratio ||
  built.themeId !== next.themeId;

export const TRACK_PAD_DP = 16;
export const FAR_WALL_DP = { x: 3, y: -7 } as const;
export const SUPPORT_WIDTH_DP = 8;

export interface TrackBox {
  /** World position of the image's top-left corner. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Bounds in dp of the nodes plus the ground under them, with room for walls and outlines. */
export const trackBox = (nodes: readonly TrackNode[], groundY: number, scale: number): TrackBox => {
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const pad = TRACK_PAD_DP / scale;
  const left = Math.min(...xs) - pad;
  const top = Math.max(...ys) + pad;
  return {
    left,
    top,
    width: (Math.max(...xs) + pad - left) * scale,
    height: (top - Math.min(groundY, ...ys) + pad) * scale,
  };
};

/**
 * Where the track image sits on screen when it was painted at `paintScale` but the view is at another scale:
 * its world corner follows the view and the picture is stretched by the ratio of the two scales.
 */
export const trackPlacement = (
  box: TrackBox,
  view: { readonly scale: number; readonly toScreen: (p: { x: number; y: number }) => { x: number; y: number } },
  paintScale: number,
  texel: number,
): { readonly corner: { readonly x: number; readonly y: number }; readonly scale: number } => ({
  corner: view.toScreen({ x: box.left, y: box.top }),
  scale: view.scale / paintScale / texel,
});

const SNAP_M = 1e-6;

/** Nodes where one piece ends and the next begins; the track's own start and end are not joints. */
export const jointsOf = (pieces: readonly PieceKind[], nodes: readonly TrackNode[]): TrackNode[] => {
  let distance = 0;
  const at = pieces.slice(0, -1).map((kind) => {
    distance += PIECES[kind].reduce((sum, seg) => sum + seg.length, 0);
    return distance;
  });
  return at.flatMap((d) => nodes.filter((n) => Math.abs(n.distance - d) < SNAP_M));
};
