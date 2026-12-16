import { describe, expect, it } from 'vitest';
import { buildTrack, TRACK_START } from '../../core';
import { TRACK_WIDTH_PX, trackStroke } from './trackStroke';

const scale = 50;
const halfWidth = TRACK_WIDTH_PX / 2 / scale;

describe('trackStroke', () => {
  it('runs half a stroke below a level track', () => {
    const nodes = buildTrack({ ...TRACK_START, startHeadingDeg: 0, pieces: ['straight'] });
    expect(trackStroke(nodes, scale)).toEqual(nodes.map(({ x, y }) => ({ x, y: y - halfWidth })));
  });

  it('stays on the outer side where a loop turns over', () => {
    const nodes = buildTrack({ ...TRACK_START, startHeadingDeg: 180, pieces: ['straight'] });
    for (const [i, point] of trackStroke(nodes, scale).entries()) {
      expect(point.y).toBeCloseTo((nodes[i]?.y ?? 0) + halfWidth);
    }
  });
});
