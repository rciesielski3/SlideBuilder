import { describe, expect, it } from 'vitest';
import { PLAY_SHAPE, TRASH_SHAPE, UNDO_SHAPE, type Shape } from './iconShapes';

const xs = (shape: Shape): number[] =>
  shape.flatMap((part) => (part.kind === 'dot' ? [part.at.x] : part.points.map((p) => p.x)));

describe('icon shapes', () => {
  it('points the play triangle to the right', () => {
    expect(Math.max(...xs(PLAY_SHAPE))).toBe(23);
    expect(Math.min(...xs(PLAY_SHAPE))).toBe(-14);
  });

  it('bends the undo arrow round to the right and heads it to the left', () => {
    expect(Math.max(...xs(UNDO_SHAPE))).toBeCloseTo(17);
    expect(Math.min(...xs(UNDO_SHAPE))).toBe(-16);
  });

  it('draws the bin as one solid body with a lid and two slats', () => {
    expect(TRASH_SHAPE.filter((part) => part.kind === 'fill')).toHaveLength(1);
    expect(TRASH_SHAPE.filter((part) => part.colour !== undefined)).toHaveLength(2);
  });
});
