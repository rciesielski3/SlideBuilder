import { describe, expect, it } from 'vitest';
import { dashedOutline } from './dashes';

const length = (run: readonly { x: number; y: number }[]): number =>
  run.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - (run[i]?.x ?? 0), p.y - (run[i]?.y ?? 0)), 0);

describe('dashed outline', () => {
  const rect = { x: 0, y: 0, width: 200, height: 100 };

  it('cuts the outline into dashes of the given length', () => {
    const runs = dashedOutline(rect, 16, 9, 7);
    expect(runs.length).toBeGreaterThan(20);
    for (const run of runs.slice(0, -1)) expect(length(run)).toBeCloseTo(9, 5);
  });

  it('keeps every dash on the outline of the rectangle', () => {
    for (const run of dashedOutline(rect, 16, 9, 7))
      for (const { x, y } of run) {
        expect(x).toBeGreaterThanOrEqual(-1e-9);
        expect(x).toBeLessThanOrEqual(200 + 1e-9);
        expect(y).toBeGreaterThanOrEqual(-1e-9);
        expect(y).toBeLessThanOrEqual(100 + 1e-9);
      }
  });

  it('leaves gaps, so the dashes cover only dash / (dash + gap) of the outline', () => {
    const total = dashedOutline(rect, 0, 9, 7).reduce((sum, run) => sum + length(run), 0);
    expect(total / 600).toBeCloseTo(9 / 16, 1);
  });
});
