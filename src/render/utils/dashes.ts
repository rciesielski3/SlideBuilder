import type { Point } from '../../core';
import type { Rect } from './layout';

const ARC_STEPS = 6;

// the outline of a rounded rectangle, clockwise from the end of the top-left corner
const outline = ({ x, y, width, height }: Rect, radius: number): Point[] => {
  const r = Math.min(radius, width / 2, height / 2);
  const corners = [
    { cx: x + width - r, cy: y + r, from: -Math.PI / 2 },
    { cx: x + width - r, cy: y + height - r, from: 0 },
    { cx: x + r, cy: y + height - r, from: Math.PI / 2 },
    { cx: x + r, cy: y + r, from: Math.PI },
  ];
  const points = corners.flatMap(({ cx, cy, from }) =>
    Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
      const angle = from + (i / ARC_STEPS) * (Math.PI / 2);
      return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
    }),
  );
  return [{ x: x + r, y }, ...points, { x: x + r, y }];
};

/** Polylines of a dashed rounded rectangle; Phaser Graphics has no dashed stroke. */
export const dashedOutline = (rect: Rect, radius: number, dash: number, gap: number): Point[][] => {
  const points = outline(rect, radius);
  const runs: Point[][] = [];
  let run: Point[] | undefined = [points[0] ?? { x: rect.x, y: rect.y }];
  let left = dash;
  let drawing = true;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1];
    const to = points[i];
    if (!start || !to) continue;
    let from: Point = start;
    let length = Math.hypot(to.x - from.x, to.y - from.y);
    while (length >= left) {
      const t = left / length;
      const cut: Point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      if (drawing && run) runs.push([...run, cut]);
      drawing = !drawing;
      run = drawing ? [cut] : undefined;
      length -= left;
      left = drawing ? dash : gap;
      from = cut;
    }
    left -= length;
    if (drawing && run) run.push(to);
  }
  if (drawing && run && run.length > 1) runs.push(run);
  return runs;
};
