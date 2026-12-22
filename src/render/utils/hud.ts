import { MAX_PIECES, playbackAt, type Outcome } from '../../core';
import { STRINGS } from '../strings';
import type { FlowState } from './flow';

export interface Result {
  readonly outcome: Outcome;
  readonly outcomeLabel: string;
  readonly score: string;
  readonly topSpeed: string;
}

export interface Hud {
  readonly speed: string;
  readonly count: string;
  readonly result: Result | undefined;
}

export const toKmh = (metresPerSecond: number): number => Math.round(metresPerSecond * 3.6);

const speedOf = (metresPerSecond: number): string => `${String(toKmh(metresPerSecond))} ${STRINGS.speedUnit}`;

export const hudText = (state: FlowState): Hud => {
  if (state.screen === 'build') {
    return { speed: '', count: STRINGS.pieceCount(state.draft.pieces.length, MAX_PIECES), result: undefined };
  }
  const { ride, crash, score, params } = state.run;
  if (state.screen === 'score') {
    const result = {
      outcome: ride.outcome,
      outcomeLabel: STRINGS.outcome[ride.outcome],
      score: String(score),
      topSpeed: `${STRINGS.topSpeed} ${speedOf(ride.topSpeed)}`,
    };
    return { speed: '', count: '', result };
  }
  const playback = playbackAt(ride, crash, state.elapsed, params.gravity);
  const speed = playback.phase === 'ride' ? speedOf(Math.min(playback.rider.speed, ride.topSpeed)) : '';
  return { speed, count: '', result: undefined };
};
