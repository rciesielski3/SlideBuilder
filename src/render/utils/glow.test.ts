import { describe, expect, it } from 'vitest';
import { buildTrack, TRACK_START, type PieceKind, type Point, type TrackNode } from '../../core';
import { glowFrame, glowStrength, type GlowFrame } from './glow';
import { FLAG_OFFSET_M, sandboxSpan } from './stageProps';
import { buildView, type ViewTransform } from './view';

const SCREEN = { width: 844, height: 390 };
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const TRACKS: readonly (readonly PieceKind[])[] = [[], ['straight'], Array<PieceKind>(12).fill('curve-down')];

describe('the strength of the glow', () => {
  it('is whole in the middle, gone at the edge and beyond, and only ever fades', () => {
    expect(glowStrength(0)).toBe(1);
    expect(glowStrength(1)).toBe(0);
    expect(glowStrength(2)).toBe(0);
    const steps = Array.from({ length: 101 }, (_, i) => glowStrength(i / 100));
    for (const [i, strength] of steps.entries()) expect(strength).toBeLessThanOrEqual(steps[i - 1] ?? 1);
  });

  it('is flat where it starts and where it ends, so that neither shows as an edge', () => {
    expect(1 - glowStrength(0.01)).toBeLessThan(0.001);
    expect(glowStrength(0.99)).toBeLessThan(0.001);
  });
});

describe('the frame of the glow', () => {
  const frameOf = (
    pieces: readonly PieceKind[],
    shift = { x: 0, y: 0 },
  ): GlowFrame & { pole: number; nodes: TrackNode[]; view: ViewTransform } => {
    const nodes = buildTrack({ ...TRACK_START, pieces: [...pieces] });
    const built = buildView(nodes, SCREEN, NONE);
    const view = {
      scale: built.scale,
      toScreen: (p: Point): Point => {
        const at = built.toScreen(p);
        return { x: at.x + shift.x, y: at.y + shift.y };
      },
    };
    const pole = view.toScreen({ x: sandboxSpan(nodes).right + FLAG_OFFSET_M, y: 0 }).x;
    return { ...glowFrame(nodes, view, SCREEN), pole, nodes, view };
  };
  // a camera far down or along the track, as in a long ride
  const SHIFTS = [
    { x: 0, y: 0 },
    { x: -2000, y: 0 },
    { x: 0, y: 1500 },
    { x: 600, y: -900 },
  ];

  it.each(TRACKS)('stands on the built track %j', (...pieces) => {
    const { x, y, nodes, view } = frameOf(pieces);
    const ends = [nodes[0], nodes.at(-1)].map((n) => view.toScreen({ x: n?.x ?? NaN, y: 0 }).x);
    expect(x).toBeGreaterThanOrEqual(Math.min(...ends));
    expect(x).toBeLessThanOrEqual(Math.max(...ends));
    expect(y).toBeGreaterThanOrEqual(SCREEN.height * 0.35);
    expect(y).toBeLessThanOrEqual(SCREEN.height * 0.65);
  });

  it.each(TRACKS)('never passes the flag pole, wherever the camera is, on %j', (...pieces) => {
    for (const shift of SHIFTS) {
      const { x, rx, ry, pole } = frameOf(pieces, shift);
      expect(rx).toBeGreaterThan(0);
      expect(x + rx).toBeLessThanOrEqual(pole + 1e-9);
      expect(rx).toBeLessThanOrEqual(SCREEN.width * 0.34);
      expect(ry).toBeLessThanOrEqual(Math.min(rx, SCREEN.height * 0.42));
    }
  });
});
