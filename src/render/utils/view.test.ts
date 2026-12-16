import { describe, expect, it } from 'vitest';
import { fitBounds } from './view';

const box = [
  { x: 0, y: 0 },
  { x: 10, y: 5 },
];

describe('fitBounds', () => {
  it('maps the world bounds into the screen inside the margin, y flipped', () => {
    const view = fitBounds(box, { width: 120, height: 70 }, 10);
    expect(view.scale).toBe(10);
    expect(view.toScreen({ x: 0, y: 5 })).toEqual({ x: 10, y: 10 });
    expect(view.toScreen({ x: 10, y: 0 })).toEqual({ x: 110, y: 60 });
  });

  it('uses the tighter axis so the whole track stays visible', () => {
    expect(fitBounds(box, { width: 1000, height: 70 }, 10).scale).toBe(10);
  });

  it('handles a degenerate, flat track without dividing by zero', () => {
    const view = fitBounds(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
      { width: 100, height: 100 },
      10,
    );
    expect(Number.isFinite(view.scale)).toBe(true);
  });

  it('handles a single point without dividing by zero', () => {
    expect(Number.isFinite(fitBounds([{ x: 1, y: 1 }], { width: 100, height: 100 }, 10).scale)).toBe(true);
  });

  it('never returns a negative scale on a tiny screen', () => {
    expect(fitBounds(box, { width: 10, height: 10 }, 10).scale).toBe(0);
  });
});
