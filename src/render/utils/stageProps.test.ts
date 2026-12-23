import { describe, expect, it } from 'vitest';
import { buildTrack, groundYOf, TRACK_START, type PieceKind } from '../../core';
import { FLAG_HEIGHT_M, SANDBOX_GAP_M, SANDBOX_WIDTH_M, sandboxSpan, sceneExtent, supportOf } from './stageProps';
import { TOWER, towerBox } from './tower';

const nodesOf = (...pieces: PieceKind[]): ReturnType<typeof buildTrack> => buildTrack({ ...TRACK_START, pieces });

describe('sandbox', () => {
  it('is 4.5 m wide and starts just after the last node', () => {
    const nodes = nodesOf('straight', 'curve-down', 'straight');
    const last = nodes.at(-1);
    const { left, right } = sandboxSpan(nodes);
    expect(right - left).toBe(SANDBOX_WIDTH_M);
    expect(SANDBOX_WIDTH_M).toBe(4.5);
    expect(left).toBeCloseTo((last?.x ?? 0) + SANDBOX_GAP_M);
  });
});

describe('support', () => {
  it('stands under the lowest node and reaches the ground', () => {
    const nodes = nodesOf('straight', 'curve-down', 'curve-down', 'straight');
    const lowest = nodes.reduce((a, b) => (b.y < a.y ? b : a));
    expect(supportOf(nodes)).toEqual({ x: lowest.x, top: lowest.y, bottom: groundYOf(nodes) });
  });

  it('is absent without a track', () => {
    expect(supportOf([])).toBeUndefined();
  });
});

describe('scene extent', () => {
  const nodes = nodesOf('straight', 'curve-down');
  const start = nodes[0];

  it('reaches the ladder foot left of the first node, below which the whole ladder lies', () => {
    const xs = sceneExtent(nodes).map((p) => p.x);
    const box = towerBox((start?.y ?? 0) - groundYOf(nodes));
    expect(Math.min(...xs)).toBeCloseTo((start?.x ?? 0) + box.left);
    expect(Math.min(...xs)).toBeLessThan((start?.x ?? 0) + TOWER.ladderTopX);
  });

  it('reaches above the top rail and past the flag at the end of the sandbox', () => {
    const points = sceneExtent(nodes);
    expect(Math.max(...points.map((p) => p.y))).toBeGreaterThan((start?.y ?? 0) + TOWER.railRise);
    expect(Math.max(...points.map((p) => p.x))).toBeGreaterThan(sandboxSpan(nodes).right);
    expect(points.some((p) => p.y === groundYOf(nodes) + FLAG_HEIGHT_M)).toBe(true);
  });

  it('is empty without nodes', () => {
    expect(sceneExtent([])).toEqual([]);
  });
});
