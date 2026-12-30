import type { Outcome, PieceKind, Progress } from '../core';
import type { FlowState } from './utils/flow';
import type { Button, Rect } from './utils/layout';
import type { MenuState } from './utils/menuFlow';
import type { ItemLook } from './ui/types';

export interface MenuDebugItem extends Rect {
  readonly id: string;
  readonly look: ItemLook;
  readonly tappable: boolean;
  readonly stars?: number;
  readonly missing?: number;
  readonly texts: readonly string[];
}

export interface MenuDebugState {
  readonly scene: 'menu';
  readonly screen: MenuState['screen'];
  readonly worldId?: string;
  /** The page of the world map or of the look screen shown, from 0, and how many there are. */
  readonly page?: number;
  readonly pages?: number;
  /** False while a finger or an animation moves the page. */
  readonly settled?: boolean;
  /** The theme the backdrop is painted in. */
  readonly theme?: string;
  readonly progress: Progress;
  /** The sound and vibration switches, while the settings screen shows them. */
  readonly settings?: { readonly sound: boolean; readonly vibration: boolean };
  readonly items: readonly MenuDebugItem[];
  /** Texts that belong to no item. */
  readonly labels: readonly string[];
}

export interface DebugState {
  readonly scene: string;
  readonly screen: FlowState['screen'];
  readonly confirmingClear: boolean;
  readonly levelId: string;
  readonly budget: number;
  readonly progress: Progress;
  readonly stars?: number;
  readonly goalsMet?: readonly boolean[];
  readonly pieceCount: number;
  readonly pieces: readonly PieceKind[];
  readonly rides: number;
  readonly scoreReady: boolean;
  /** The "New reward!" window while it is up; `active` once its buttons answer. */
  readonly rewardDialog?: { readonly id: string; readonly active: boolean };
  /** The "New world!" window while it is up. */
  readonly worldDialog?: { readonly id: string; readonly active: boolean };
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
