import type { TrackSpec } from './track';

export const DEMO_TRACK: TrackSpec = {
  start: { x: 0, y: 10 },
  startHeadingDeg: -40,
  pieces: ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'curve-down'],
};
