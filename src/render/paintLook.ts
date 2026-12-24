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
const FIT = 0.98;
const MUTED_ALPHA = 0.5;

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

const FACE_HEIGHT = 240;
// the face of a head card takes this share of the picture, and shrinks only when what the head wears would not fit
const FACE_SHARE = 0.92;

export interface Placement {
  readonly scale: number;
  /** Where the origin of the art lands, in the picture's own dp. */
  readonly at: { readonly x: number; readonly y: number };
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), Math.max(low, high));

/** Sizes one card's drawing by its own box, so a crown or a ponytail never changes the size of the other cards. */
export const thumbnailPlacement = (kind: 'head' | 'hair' | 'top', art: Art, size: Size): Placement => {
  const fit = Math.min(size.width / art.width, size.height / art.height) * FIT;
  if (kind === 'top') {
    return {
      scale: fit,
      at: {
        x: size.width / 2 - (art.left + art.width / 2) * fit,
        y: size.height / 2 - (art.top + art.height / 2) * fit,
      },
    };
  }
  // a hairstyle has no hat to make room for, so it takes all the room its own box fits in
  const scale = kind === 'hair' ? fit : Math.min(fit, (size.height * FACE_SHARE) / FACE_HEIGHT);
  return {
    scale,
    at: {
      x: clamp(size.width / 2, -art.left * scale, size.width - (art.left + art.width) * scale),
      y: clamp(size.height / 2, -art.top * scale, size.height - (art.top + art.height) * scale),
    },
  };
};

const paintThumbnail = (ctx: CanvasRenderingContext2D, size: Size, kind: 'head' | 'hair' | 'top', look: Look): void => {
  const art = kind === 'top' ? lookPictures(look).top : riderArt(look).head;
  const { scale, at } = thumbnailPlacement(kind, art, size);
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  art.paint(ctx);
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
