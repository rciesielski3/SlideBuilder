import { describe, expect, it } from 'vitest';
import type { TrackNode } from '../track';
import { offsetRight } from './offsetRight';

const node = (heading: number): TrackNode => ({ x: 1, y: 2, distance: 0, heading });

describe('offsetRight', () => {
  it.each([
    ['east', 0, 1, 1.5],
    ['north', Math.PI / 2, 1.5, 2],
    ['the top of a loop', Math.PI, 1, 2.5],
  ])('moves to the right of travel heading %s', (_name, heading, x, y) => {
    const [point] = offsetRight([node(heading)], 0.5);
    expect(point?.x).toBeCloseTo(x);
    expect(point?.y).toBeCloseTo(y);
  });
});
