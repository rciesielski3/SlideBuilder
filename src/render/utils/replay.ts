import { SLOWMO_SPEED, SLOWMO_WINDOW, type Ragdoll } from '../../core';
import { IMPACT_CUE } from './rideEffects';

export const REPLAY_BAR_DP = 34;

// ragdoll seconds, not wall seconds: at the slow-motion speed it stays on screen a little over twice as long
export const REPLAY_IMPACT_LIFE = 0.3;

/**
 * Where the ragdoll is `since` seconds after the ride ended, by the same mapping as playbackAt:
 * the live fall, then the replay of its last SLOWMO_WINDOW seconds, then nothing (the final pose holds).
 */
export const ragdollTimeAt = ({ crashEnd }: Ragdoll, since: number): number | undefined => {
  if (since < crashEnd) return since;
  const at = Math.max(0, crashEnd - SLOWMO_WINDOW) + (since - crashEnd) * SLOWMO_SPEED;
  return at < crashEnd ? at : undefined;
};

export const impactLife = ({ crashEnd }: Ragdoll, since: number): number =>
  since < crashEnd ? IMPACT_CUE.life : REPLAY_IMPACT_LIFE;
