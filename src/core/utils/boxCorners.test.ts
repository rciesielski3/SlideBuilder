import { describe, expect, it } from 'vitest';
import { boxCorners } from './boxCorners';

describe('boxCorners', () => {
  it('places an upright box around its centre', () => {
    expect(boxCorners({ x: 1, y: 2, angle: 0 }, 2, 4)).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 4 },
      { x: 0, y: 4 },
    ]);
  });

  it('rotates counter-clockwise in world space', () => {
    const [first] = boxCorners({ x: 0, y: 0, angle: Math.PI / 2 }, 2, 4);
    expect(first?.x).toBeCloseTo(2);
    expect(first?.y).toBeCloseTo(-1);
  });
});
