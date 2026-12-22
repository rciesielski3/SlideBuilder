import type { RideResult } from './ride';
import type { PieceKind } from './track';

const POINTS_PER_METER = 10;
const POINTS_PER_TOP_SPEED = 5;
const STYLE_PER_PIECE = 36;
// >= 2 because rounding can shift the second difference of rounded scores by < 2
const STYLE_REPEAT_STEP = 3;
const FINISH_FACTOR = 1.25;
const FLY_OFF_FACTOR = 0.5;
const HOP_AIRTIME_POINTS_PER_SECOND = 150;
const HOP_DECAY = 0.7;
export const DISMOUNT_BONUS = 50;

export const hopBonus = (airtime: number, index: number): number =>
  Math.round(airtime * HOP_AIRTIME_POINTS_PER_SECOND * HOP_DECAY ** index);

const varietyStyle = (pieces: readonly PieceKind[]): number => {
  let run = 0;
  return pieces.reduce((style, piece, i) => {
    run = piece === pieces[i - 1] ? run + 1 : 1;
    return style + Math.max(0, STYLE_PER_PIECE - STYLE_REPEAT_STEP * (run - 1));
  }, 0);
};

export const dismountBonus = ({ outcome, dismount }: RideResult): number =>
  outcome === 'finished' && dismount?.result === 'landed' ? DISMOUNT_BONUS : 0;

export const scoreRide = (ride: RideResult, pieces: readonly PieceKind[]): number => {
  const distancePoints = ride.distance * POINTS_PER_METER;
  const speedPoints = ride.topSpeed * POINTS_PER_TOP_SPEED;
  switch (ride.outcome) {
    case 'finished':
      return Math.round(
        distancePoints * FINISH_FACTOR +
          varietyStyle(pieces) +
          speedPoints +
          ride.hops.reduce((bonus, hop, i) => bonus + hopBonus(hop.airtime, i), 0) +
          dismountBonus(ride),
      );
    case 'flew-off':
      return Math.round(distancePoints * FLY_OFF_FACTOR);
    case 'stalled':
    case 'timeout':
      return Math.round(distancePoints + speedPoints);
  }
};
