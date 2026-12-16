import { playbackAt } from '../../core';
import type { FlowState } from './flow';

export interface Hud {
  readonly label: string;
  readonly speed: string;
}

export const toKmh = (metresPerSecond: number): number => Math.round(metresPerSecond * 3.6);

const speedOf = (metresPerSecond: number): string => `${String(toKmh(metresPerSecond))} km/h`;

export const hudText = (state: FlowState): Hud => {
  if (state.screen === 'build') return { label: '', speed: '' };
  const { ride, crash, score } = state.run;
  if (state.screen === 'score') {
    const result = `${ride.outcome.toUpperCase()}  score ${String(score)}  top ${speedOf(ride.topSpeed)}`;
    return { label: `${result}  (tap to ride again)`, speed: '' };
  }
  const playback = playbackAt(ride, crash, state.elapsed);
  return { label: '', speed: playback.phase === 'ride' ? speedOf(playback.rider.speed) : '' };
};
