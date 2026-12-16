import type { Point } from '../../core';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface ViewTransform {
  readonly scale: number;
  readonly toScreen: (p: Point) => Point;
}

export const fitBounds = (points: readonly Point[], screen: Size, margin: number): ViewTransform => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys);
  const worldW = Math.max(...xs) - minX || 1;
  const worldH = maxY - Math.min(...ys) || 1;
  const scale = Math.max(0, Math.min((screen.width - 2 * margin) / worldW, (screen.height - 2 * margin) / worldH));
  return {
    scale,
    toScreen: (p) => ({ x: margin + (p.x - minX) * scale, y: margin + (maxY - p.y) * scale }),
  };
};
