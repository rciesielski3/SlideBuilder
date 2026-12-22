import { canAddPiece } from '../core/draft';
import { evaluateStars, levelContext, type LevelDef, type WorldDef } from '../core/levels';
import { simulateRide } from '../core/ride';
import { scoreRide } from '../core/score';
import { buildTrack, type PieceKind } from '../core/track';

// 0 when the track is not legal on this level (budget, pieces, turning back)
export const starsOn = (world: WorldDef, level: LevelDef, pieces: readonly PieceKind[]): number => {
  const context = levelContext(world, level);
  const legal =
    pieces.length > 0 && pieces.every((piece, i) => canAddPiece({ pieces: pieces.slice(0, i) }, piece, context));
  if (!legal) return 0;
  const ride = simulateRide(buildTrack({ ...context.start, pieces }), context.params);
  return evaluateStars(level, ride, scoreRide(ride, pieces)).stars;
};
