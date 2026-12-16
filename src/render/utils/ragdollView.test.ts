import { describe, expect, it } from 'vitest';
import { buildTrack, DEMO_TRACK, simulateRagdoll, simulateRide } from '../../core';
import { boundsPoints, boxCorners } from './ragdollView';
import { fitBounds } from './view';

const nodes = buildTrack(DEMO_TRACK);

describe('boundsPoints', () => {
  it('is just the track without a crash', () => {
    expect(boundsPoints(nodes, undefined)).toEqual(nodes);
  });

  it('keeps every ragdoll position and the ground inside the fitted view', () => {
    const crash = simulateRagdoll(nodes, simulateRide(nodes));
    if (!crash) throw new Error('demo track must fly off');
    const screen = { width: 800, height: 360 };
    const view = fitBounds(boundsPoints(nodes, crash), screen, 60);
    const world = [
      ...crash.frames.flatMap((frame) => Object.values(frame.pose)),
      { x: nodes[0]?.x ?? 0, y: crash.groundY },
    ];
    for (const point of world) {
      const { x, y } = view.toScreen(point);
      expect(x).toBeGreaterThanOrEqual(60 - 1e-6);
      expect(x).toBeLessThanOrEqual(screen.width - 60 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(60 - 1e-6);
      expect(y).toBeLessThanOrEqual(screen.height - 60 + 1e-6);
    }
  });
});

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
