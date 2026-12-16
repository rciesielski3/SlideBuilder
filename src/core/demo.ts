import { TRACK_START, type TrackSpec } from './track';

export const DEMO_TRACK: TrackSpec = {
  ...TRACK_START,
  pieces: ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'curve-down'],
};
