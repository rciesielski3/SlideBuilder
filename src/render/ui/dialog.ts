import type { Gfx } from '../draw';
import { PALETTE, UI } from '../theme';
import type { Rect } from '../utils/layout';
import type { Size } from '../utils/view';
import { drawFace } from './face';

// confirmations, results and settings share one window: the screen dims and a card stands in front
export const drawDialog = (gfx: Gfx, screen: Size, window: Rect): void => {
  gfx.fillStyle(PALETTE.ink, UI.dim).fillRect(0, 0, screen.width, screen.height);
  drawFace(gfx, window, PALETTE.surface, 'active');
};
