import type { PieceKind } from '../../core';
import type { ButtonId } from './flow';

export type IconId = PieceKind | 'arrow-left' | 'loop' | 'play' | 'hammer';

export const BUTTON_ICONS: Readonly<Record<ButtonId, IconId>> = {
  straight: 'straight',
  'curve-down': 'curve-down',
  'curve-up': 'curve-up',
  bump: 'bump',
  undo: 'arrow-left',
  ride: 'play',
  build: 'hammer',
  replay: 'loop',
};
