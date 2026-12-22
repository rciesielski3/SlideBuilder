import { DEFAULT_RIDE, type RideParams } from '../ride';
import { TRACK_START, type PieceKind, type TrackSpec } from '../track';
import type { LevelDef, PhysicsModifier, WorldDef } from './schema';

export interface LevelContext {
  readonly budget: number;
  readonly pieces: readonly PieceKind[];
  readonly params: RideParams;
  readonly start: Pick<TrackSpec, 'start' | 'startHeadingDeg'>;
}

const scaleOf = (
  level: PhysicsModifier | undefined,
  world: PhysicsModifier | undefined,
): Record<'gravity' | 'friction' | 'drag', number> => ({
  gravity: level?.gravityScale ?? world?.gravityScale ?? 1,
  friction: level?.frictionScale ?? world?.frictionScale ?? 1,
  drag: level?.dragScale ?? world?.dragScale ?? 1,
});

export const levelContext = (world: WorldDef, level: LevelDef): LevelContext => {
  const scale = scaleOf(level.physics, world.physics);
  return {
    budget: level.budget,
    pieces: level.pieces ?? world.pieces,
    params: {
      ...DEFAULT_RIDE,
      gravity: DEFAULT_RIDE.gravity * scale.gravity,
      friction: DEFAULT_RIDE.friction * scale.friction,
      drag: DEFAULT_RIDE.drag * scale.drag,
      startSpeed: level.start?.startSpeed ?? DEFAULT_RIDE.startSpeed,
    },
    start: {
      ...TRACK_START,
      startHeadingDeg: level.start?.startHeadingDeg ?? TRACK_START.startHeadingDeg,
    },
  };
};
