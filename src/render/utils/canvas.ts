import { css } from '../theme';

export const GOLDEN = 0.618033988749895;
export const TAU = Math.PI * 2;

export const fill = (ctx: CanvasRenderingContext2D, colour: number): void => {
  ctx.fillStyle = css(colour);
};

export const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
};
