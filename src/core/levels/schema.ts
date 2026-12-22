import type { PieceKind } from '../track';

export const WORLD_SCHEMA_VERSION = 1;

export type Goal =
  | { readonly type: 'finish' }
  | { readonly type: 'minHops'; readonly value: number }
  | { readonly type: 'minTopSpeed'; readonly value: number }
  | { readonly type: 'landOnFeet' }
  | { readonly type: 'maxTime'; readonly value: number }
  | { readonly type: 'minScore'; readonly value: number };

export interface Reward {
  readonly kind: 'skin' | 'piece';
  readonly id: string;
  readonly when: 'complete' | 'threeStars';
}

export interface PhysicsModifier {
  readonly gravityScale?: number;
  readonly frictionScale?: number;
  readonly dragScale?: number;
}

export interface LevelDef {
  readonly id: string;
  readonly name: string;
  readonly budget: number;
  readonly pieces?: readonly PieceKind[];
  readonly start?: { readonly startHeadingDeg?: number; readonly startSpeed?: number };
  readonly physics?: PhysicsModifier;
  readonly stars: readonly [Goal, Goal, Goal];
  readonly reference: readonly PieceKind[];
  readonly reward?: Reward;
}

export interface WorldDef {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly order: number;
  readonly name: string;
  readonly theme: string;
  readonly pieces: readonly PieceKind[];
  readonly physics?: PhysicsModifier;
  readonly unlock: { readonly minStars: number };
  readonly levels: readonly LevelDef[];
}
