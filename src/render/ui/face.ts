import type { Gfx } from '../draw';
import { PALETTE, UI } from '../theme';
import { mix } from '../utils/colour';
import type { Rect } from '../utils/layout';

export type FaceState = 'active' | 'pressed' | 'disabled';

const LIP_SHADE = 0.35;

// disabled colours are blended into the bar instead of drawn translucent, so the lip never shows through the face
export const faded = (colour: number): number => mix(PALETTE.strip, colour, UI.disabledStrength);

// a button with a dark lip under its face and a gloss on top, the sticker look of the design
export const drawFace = (gfx: Gfx, { x, y, width, height }: Rect, fill: number, state: FaceState): void => {
  const radius = Math.min(UI.radius, height / 2);
  const face = state === 'pressed' ? PALETTE.pressed : fill;
  const tone = (colour: number): number => (state === 'disabled' ? faded(colour) : colour);
  const outline = tone(PALETTE.ink);
  gfx.fillStyle(tone(mix(face, PALETTE.ink, LIP_SHADE)), 1).fillRoundedRect(x, y + UI.lip, width, height, radius);
  gfx.lineStyle(UI.outline, outline, 1).strokeRoundedRect(x, y + UI.lip, width, height, radius);
  gfx.fillStyle(tone(face), 1).fillRoundedRect(x, y, width, height, radius);
  gfx.lineStyle(UI.outline, outline, 1).strokeRoundedRect(x, y, width, height, radius);
  if (state === 'pressed') return;
  const { alpha, inset, top, height: glossHeight } = UI.gloss;
  const glossAlpha = state === 'disabled' ? alpha * UI.disabledStrength : alpha;
  gfx
    .fillStyle(PALETTE.surface, glossAlpha)
    .fillRoundedRect(x + inset, y + top, width - 2 * inset, glossHeight, glossHeight / 2);
};
