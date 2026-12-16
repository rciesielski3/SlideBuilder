import { PIECES, type PieceKind, type Point } from '../../core';
import type { ButtonId, FlowState } from './flow';
import type { Size } from './view';

export const BUTTON_SIZE = 64;
const MAX_GAP = 16;
const PADDING = 8;
export const BAR_HEIGHT = BUTTON_SIZE + 2 * PADDING;

export interface Button extends Point, Size {
  readonly id: ButtonId;
}

const BAR_IDS: readonly ButtonId[] = [...(Object.keys(PIECES) as PieceKind[]), 'undo', 'ride'];

const button = (id: ButtonId, x: number, screen: Size): Button => ({
  id,
  x,
  y: screen.height - PADDING - BUTTON_SIZE,
  width: BUTTON_SIZE,
  height: BUTTON_SIZE,
});

export const buttonLayout = (screen: FlowState['screen'], size: Size): Button[] => {
  if (screen === 'playing') return [];
  if (screen === 'score') return [button('build', PADDING, size)];
  const count = BAR_IDS.length;
  const gap = Math.min(MAX_GAP, (size.width - count * BUTTON_SIZE) / (count + 1));
  const left = (size.width - count * BUTTON_SIZE - (count - 1) * gap) / 2;
  return BAR_IDS.map((id, i) => button(id, left + i * (BUTTON_SIZE + gap), size));
};

export const hitButton = (buttons: readonly Button[], { x, y }: Point): ButtonId | undefined =>
  buttons.find((b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height)?.id;
