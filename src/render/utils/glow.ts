import { groundYOf, type TrackNode } from '../../core';
import { FLAG_OFFSET_M, sandboxSpan } from './stageProps';
import type { Size, ViewTransform } from './view';

// shares of the screen: how far the glow reaches, and where its middle wants to stand while the track passes there
const REACH = { across: 0.34, up: 0.42 } as const;
const MIDDLE_X = { from: 0.35, to: 0.5 } as const;
const MIDDLE_Y = { from: 0.35, to: 0.65 } as const;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Share of the glow's peak left at `r` radii from its centre; flat at both ends, so no rim shows. */
export const glowStrength = (r: number): number => {
  const t = Math.min(1, Math.max(0, r));
  return 1 - t * t * (3 - 2 * t);
};

export interface GlowFrame {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

/**
 * The ellipse of the warm light, on screen: on the track, near the middle of the screen. It never reaches past the flag
 * pole, so it cannot pale what the flag stands against.
 */
export const glowFrame = (nodes: readonly TrackNode[], view: ViewTransform, { width, height }: Size): GlowFrame => {
  const startX = nodes[0]?.x ?? 0;
  const startY = nodes[0]?.y ?? 0;
  const endX = nodes.at(-1)?.x ?? startX;
  const across = (x: number): number => view.toScreen({ x, y: 0 }).x;
  const track = view.toScreen({ x: (startX + endX) / 2, y: (startY + groundYOf(nodes)) / 2 });
  // a track that curls back on itself ends left of its start
  const [left, right] = [across(Math.min(startX, endX)), across(Math.max(startX, endX))];
  const x = clamp(clamp(track.x, width * MIDDLE_X.from, width * MIDDLE_X.to), left, right);
  const rx = Math.min(across(sandboxSpan(nodes).right + FLAG_OFFSET_M) - x, width * REACH.across);
  return {
    x,
    y: clamp(track.y, height * MIDDLE_Y.from, height * MIDDLE_Y.to),
    rx,
    ry: Math.min(rx, height * REACH.up),
  };
};
