import type { Ragdoll } from '../../core';
import { IMPACT_CUE } from './rideEffects';

export const REPLAY_BAR_DP = 34;

// ragdoll seconds, not wall seconds: at the slow-motion speed it stays on screen a little over twice as long
export const REPLAY_IMPACT_LIFE = 0.3;

export const impactLife = ({ crashEnd }: Ragdoll, since: number): number =>
  since < crashEnd ? IMPACT_CUE.life : REPLAY_IMPACT_LIFE;
