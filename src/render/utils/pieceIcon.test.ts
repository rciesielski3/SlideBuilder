import { describe, expect, it } from 'vitest';
import { PIECES, type PieceKind } from '../../core';
import { offsetLine, pieceIcon, tiesOf } from './pieceIcon';

const SIZE = 48;

const shape = (kind: PieceKind): { start: number; end: number; top: number; bottom: number } => {
  const ys = pieceIcon(kind, SIZE).map((p) => p.y);
  return { start: ys[0] ?? NaN, end: ys.at(-1) ?? NaN, top: Math.min(...ys), bottom: Math.max(...ys) };
};

describe('pieceIcon', () => {
  it.each(Object.keys(PIECES) as PieceKind[])('keeps the %s icon inside its box', (kind) => {
    for (const { x, y } of pieceIcon(kind, SIZE)) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y)).toBeLessThanOrEqual(SIZE);
    }
  });

  it('draws straight as a flat line', () => {
    const { top, bottom } = shape('straight');
    expect(bottom - top).toBeCloseTo(0);
  });

  it('draws curve-down falling and curve-up rising, far enough to tell apart', () => {
    const down = shape('curve-down');
    const up = shape('curve-up');
    expect(down.end - down.start).toBeGreaterThan(SIZE * 0.25);
    expect(up.start - up.end).toBeGreaterThan(SIZE * 0.25);
  });

  it('draws bump nearly level at both ends with a visible hump', () => {
    const { start, end, top, bottom } = shape('bump');
    expect(Math.abs(end - start)).toBeLessThan(SIZE * 0.05);
    expect(bottom).toBe(Math.max(start, end));
    expect(start - top).toBeGreaterThan(SIZE * 0.15);
  });
});

describe('offsetLine', () => {
  it('moves a line to the right of the way it runs, as seen on screen', () => {
    const eastward = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(offsetLine(eastward, 2).map((p) => p.y)).toEqual([2, 2]);
    expect(offsetLine(eastward, -2).map((p) => p.y)).toEqual([-2, -2]);
  });
});

describe('tiesOf', () => {
  const TIES = { pitch: 10.5, width: 4, depth: 8, ink: 1.5 };

  it.each(['straight', 'curve-down', 'curve-up', 'bump'] as const)(
    'stands upright ties under a %s icon, clear of each other and inside it',
    (kind) => {
      const points = pieceIcon(kind, 48);
      const ties = tiesOf(points, TIES);
      expect(ties.length).toBeGreaterThanOrEqual(3);
      ties.forEach((tie, i) => {
        expect(tie.x - TIES.ink).toBeGreaterThanOrEqual((points[0]?.x ?? 0) - 1e-9);
        expect(tie.x + tie.width + TIES.ink).toBeLessThanOrEqual((points.at(-1)?.x ?? 0) + 1e-9);
        const before = ties[i - 1];
        if (before) expect(tie.x - TIES.ink - (before.x + before.width + TIES.ink)).toBeGreaterThan(1);
      });
    },
  );

  it('hangs each tie from the line of the piece at its middle', () => {
    for (const { x, y, width } of tiesOf(pieceIcon('straight', 48), TIES)) {
      expect(y).toBeCloseTo(24);
      expect(x + width / 2).toBeGreaterThan(0);
    }
  });
});
