import type { Outcome, PieceKind } from '../core';
import type { FlowState } from './utils/flow';
import type { Button } from './utils/layout';

export interface DebugState {
  readonly scene: string;
  readonly screen: FlowState['screen'];
  readonly confirmingClear: boolean;
  readonly pieceCount: number;
  readonly pieces: readonly PieceKind[];
  readonly rides: number;
  readonly scoreReady: boolean;
  readonly buttons: readonly Button[];
  readonly outcome?: Outcome;
  readonly score?: number;
  readonly dismount?: { readonly result: 'landed' | 'fell'; readonly impactSpeed: number };
  readonly ragdollFrames?: number;
  readonly rideMs?: number;
  readonly ragdollMs?: number;
  readonly ragdollReadyAtMs?: number;
  readonly crashFrameAtMs?: number;
  readonly readinessMarginMs?: number;
  readonly holdPoseFallback?: boolean;
  readonly holdPoseFallbackFrames?: number;
}
