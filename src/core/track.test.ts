import { describe, expect, it } from 'vitest';
import { buildTrack, CURVE_ANGLE_DEG, PIECES } from './track';

const origin = { x: 0, y: 0 };

describe('buildTrack', () => {
  it('lays a straight piece along the start heading', () => {
    const nodes = buildTrack({ start: origin, startHeadingDeg: 0, pieces: ['straight'] });
    expect(nodes).toHaveLength(2);
    expect(nodes[1]?.x).toBeCloseTo(2);
    expect(nodes[1]?.y).toBeCloseTo(0);
    expect(nodes[1]?.distance).toBeCloseTo(2);
  });

  it('turns the heading by the piece angle on a curve', () => {
    const nodes = buildTrack({ start: origin, startHeadingDeg: 0, pieces: ['curve-up'] });
    expect(nodes.at(-1)?.heading).toBeCloseTo((CURVE_ANGLE_DEG * Math.PI) / 180);
    expect(nodes.at(-1)?.y).toBeGreaterThan(0);
  });

  it('keeps the heading unchanged after a bump', () => {
    const nodes = buildTrack({ start: origin, startHeadingDeg: -10, pieces: ['bump'] });
    expect(nodes.at(-1)?.heading).toBeCloseTo((-10 * Math.PI) / 180);
  });

  it('accumulates distance across chained pieces', () => {
    const pieces = ['straight', 'curve-down', 'bump'] as const;
    const expected = pieces.flatMap((p) => PIECES[p]).reduce((sum, seg) => sum + seg.length, 0);
    const nodes = buildTrack({ start: origin, startHeadingDeg: 0, pieces: [...pieces] });
    expect(nodes.at(-1)?.distance).toBeCloseTo(expected);
  });
});
