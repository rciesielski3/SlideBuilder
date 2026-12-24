import { skinsOf } from '../content/skins';
import type { Look } from '../core';
import type { Paint } from './paintBackdrop';
import { rounded } from './lookArt/paint';
import { lookPictures, riderArt, type Art } from './riderArt';
import { css, PALETTE } from './theme';
import type { PictureSpec } from './ui/types';
import { greyscale, mix } from './utils/colour';
import type { Size } from './utils/view';

const CORNER = 11;
const GROUND = { share: 0.14, line: 3, feet: 0.5 } as const;
const MARGIN = 10;
const SHADOW = { alpha: 0.2, radius: 95, height: 6 } as const;
// a card's picture keeps a little air around the largest thing of its slot
const FIT = 0.94;
const MUTED_ALPHA = 0.5;

const union = (arts: readonly Art[]): { left: number; top: number; width: number; height: number } => {
  const left = Math.min(...arts.map((a) => a.left));
  const top = Math.min(...arts.map((a) => a.top));
  const right = Math.max(...arts.map((a) => a.left + a.width));
  const bottom = Math.max(...arts.map((a) => a.top + a.height));
  return { left, top, width: right - left, height: bottom - top };
};

const paintScene = (ctx: CanvasRenderingContext2D, size: Size, look: Look): void => {
  ctx.clip(rounded(0, 0, size.width, size.height, CORNER));
  const sky = ctx.createLinearGradient(0, 0, 0, size.height);
  sky.addColorStop(0, css(PALETTE.sky));
  sky.addColorStop(1, css(mix(PALETTE.sky, PALETTE.surface, 0.6)));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, size.width, size.height);
  const groundHeight = size.height * GROUND.share;
  const groundTop = size.height - groundHeight;
  ctx.fillStyle = css(PALETTE.ground);
  ctx.fillRect(0, groundTop, size.width, groundHeight);
  ctx.fillStyle = css(PALETTE.ink);
  ctx.fillRect(0, groundTop, size.width, GROUND.line);
  const art = lookPictures(look).relaxed;
  const feet = groundTop + groundHeight * GROUND.feet;
  const k = Math.min((feet - MARGIN) / (art.pivotY - art.top), (size.width - 2 * MARGIN) / art.width);
  // the body stays in the middle; long hair or a ponytail only moves it when it would leave the picture
  const x = Math.min(Math.max(size.width / 2, MARGIN - art.left * k), size.width - MARGIN - (art.left + art.width) * k);
  ctx.globalAlpha = SHADOW.alpha;
  ctx.fillStyle = css(PALETTE.shade);
  ctx.beginPath();
  ctx.ellipse(x, feet, SHADOW.radius * k, SHADOW.height, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(x, feet);
  ctx.scale(k, k);
  ctx.translate(0, -art.pivotY);
  art.paint(ctx);
  ctx.restore();
};

const artsOf = (kind: 'head' | 'hair' | 'top', look: Look): readonly Art[] => {
  if (kind === 'top') return [lookPictures(look).top];
  return skinsOf(kind).map((skin) => riderArt({ ...look, [kind]: skin.id }).head);
};

const paintThumbnail = (ctx: CanvasRenderingContext2D, size: Size, kind: 'head' | 'hair' | 'top', look: Look): void => {
  const arts = artsOf(kind, look);
  const own = kind === 'top' ? arts[0] : riderArt(look).head;
  if (!own) return;
  const box = union(arts);
  const k = Math.min(size.width / box.width, size.height / box.height) * FIT;
  ctx.translate(size.width / 2 - (box.left + box.width / 2) * k, size.height / 2 - (box.top + box.height / 2) * k);
  ctx.scale(k, k);
  own.paint(ctx);
};

const mute = (ctx: CanvasRenderingContext2D): void => {
  // per pixel, as the world previews are muted: some Android WebViews ignore the canvas blend modes
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  greyscale(image.data);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = (image.data[i] ?? 0) * MUTED_ALPHA;
  ctx.putImageData(image, 0, 0);
};

/** The rider on the grass, or one thing of one slot sized like its neighbours, painted once into the Look screen. */
export const paintPicture =
  ({ kind, look, muted }: Pick<PictureSpec, 'kind' | 'look' | 'muted'>, size: Size): Paint =>
  (ctx) => {
    ctx.save();
    if (kind === 'scene') paintScene(ctx, size, look);
    else paintThumbnail(ctx, size, kind, look);
    ctx.restore();
    if (muted) mute(ctx);
  };
