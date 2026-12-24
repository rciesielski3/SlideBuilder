import { groundYOf, type Point, type TrackNode } from '../../core';
import { TOWER, towerBox } from './tower';

export const SANDBOX_WIDTH_M = 5.5;
export const SANDBOX_GAP_M = 0.4;
export const FLAG_HEIGHT_M = 1.3;
export const FLAG_OFFSET_M = 0.5;
export const FLAG_WIDTH_M = 0.7;
export const SANDBOX_DEPTH_M = 0.45;
export const PROPS_PAD_M = 0.15;

export interface Span {
  readonly left: number;
  readonly right: number;
}

/** Where the sandbox lies on the ground, right after the last track node. */
export const sandboxSpan = (nodes: readonly TrackNode[]): Span => {
  const end = nodes.at(-1)?.x ?? 0;
  const left = end + SANDBOX_GAP_M;
  return { left, right: left + SANDBOX_WIDTH_M };
};

/** World position of the top-left corner of the sandbox-and-flag picture. */
export const propsCorner = (nodes: readonly TrackNode[]): Point => ({
  x: sandboxSpan(nodes).left - PROPS_PAD_M,
  y: groundYOf(nodes) + FLAG_HEIGHT_M + PROPS_PAD_M,
});

export interface Support {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

/** The single support stands under the lowest node and reaches the ground. */
export const supportOf = (nodes: readonly TrackNode[]): Support | undefined => {
  const lowest = nodes.reduce<TrackNode | undefined>((low, n) => (!low || n.y < low.y ? n : low), undefined);
  return lowest && { x: lowest.x, top: lowest.y, bottom: groundYOf(nodes) };
};

/** Far top corner of the flag, the last thing on the ground that a camera has to show. */
export const flagPoint = (nodes: readonly TrackNode[]): Point => ({
  x: sandboxSpan(nodes).right + FLAG_OFFSET_M + FLAG_WIDTH_M + PROPS_PAD_M,
  y: groundYOf(nodes) + FLAG_HEIGHT_M,
});

/** Points the build camera keeps on screen: track, whole tower with ladder and rail, sandbox and flag. */
export const sceneExtent = (nodes: readonly TrackNode[]): Point[] => {
  const start = nodes[0];
  if (!start) return [];
  const ground = groundYOf(nodes);
  const box = towerBox(start.y - ground);
  return [
    ...nodes,
    { x: start.x + box.left, y: ground },
    { x: start.x + TOWER.nearRightX, y: start.y + box.top },
    flagPoint(nodes),
  ];
};
