import type { PieceKind } from '../../core';
import type { ButtonId } from './flow';

export type IconId = PieceKind | 'undo' | 'play' | 'trash' | 'check';

// the dialog buttons carry only their label
export const BUTTON_ICONS: Readonly<Partial<Record<ButtonId, IconId>>> = {
  straight: 'straight',
  'curve-down': 'curve-down',
  'curve-up': 'curve-up',
  bump: 'bump',
  undo: 'undo',
  clear: 'trash',
  ride: 'play',
};
