import { describe, expect, it } from 'vitest';
import { buildTrack, DEMO_TRACK, simulateRagdoll, simulateRide } from '../../core';
import { boundsPoints } from './ragdollView';
import { fitBounds } from './view';

const nodes = buildTrack({ ...DEMO_TRACK, pieces: ['curve-down', 'curve-down', 'curve-down', 'curve-down'] });

describe('boundsPoints', () => {
  it('is just the track without a crash', () => {
    expect(boundsPoints(nodes, undefined)).toEqual(nodes);
  });

  it('keeps every ragdoll position and the ground inside the fitted view', () => {
    const crash = simulateRagdoll(nodes, simulateRide(nodes));
    if (!crash) throw new Error('demo track must fly off');
    const screen = { width: 800, height: 360 };
    const view = fitBounds(boundsPoints(nodes, crash), screen, { top: 60, right: 60, bottom: 60, left: 60 });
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
