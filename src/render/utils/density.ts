import type { Point } from '../../core';
import type { Size } from './view';

// Full-resolution canvas of a 1080p phone is about 2.6 M pixels; larger screens drop to this budget.
export const MAX_BACKING_PIXELS = 3_000_000;

export interface ScaleLike {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
}

/** Physical pixels per dp the canvas is drawn at; fixed for the session. */
export const pixelRatio = (deviceRatio: number, screen: Size): number => {
  const budget = Math.sqrt(MAX_BACKING_PIXELS / Math.max(1, screen.width * screen.height));
  const ratio = Math.min(Number.isFinite(deviceRatio) ? deviceRatio : 1, budget);
  return Math.max(1, ratio);
};

export const backingSize = (css: Size, ratio: number): Size => ({
  width: Math.max(1, Math.round(css.width * ratio)),
  height: Math.max(1, Math.round(css.height * ratio)),
});

// The canvas holds ratio physical pixels per dp and is shown at zoom = 1 / ratio.
export const ratioOf = ({ zoom }: Pick<ScaleLike, 'zoom'>): number => 1 / zoom;

export const dpSize = ({ width, height, zoom }: ScaleLike): Size => ({ width: width * zoom, height: height * zoom });

export const toDp = ({ x, y }: Point, { zoom }: Pick<ScaleLike, 'zoom'>): Point => ({ x: x * zoom, y: y * zoom });
