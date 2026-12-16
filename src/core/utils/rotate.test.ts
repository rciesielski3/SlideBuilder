import { describe, expect, it } from 'vitest';
import { rotate } from './rotate';

describe('rotate', () => {
  it('turns a point counter-clockwise about the origin', () => {
    const { x, y } = rotate({ x: 2, y: 1 }, Math.PI / 2);
    expect(x).toBeCloseTo(-1);
    expect(y).toBeCloseTo(2);
  });

  it('leaves a point alone at angle zero', () => {
    expect(rotate({ x: 2, y: 1 }, 0)).toEqual({ x: 2, y: 1 });
  });
});
