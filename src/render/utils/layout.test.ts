import { describe, expect, it } from 'vitest';
import { BAR_HEIGHT, buttonLayout, hitButton } from './layout';

const screens = [
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 844, height: 390 },
  { width: 915, height: 412 },
  { width: 2400, height: 1080 },
];

describe.each(screens)('buttons on a $width x $height screen', (size) => {
  const build = buttonLayout('build', size);

  it('offers the four pieces, undo and ride in one bottom bar', () => {
    expect(build.map((b) => b.id)).toEqual(['straight', 'curve-down', 'curve-up', 'bump', 'undo', 'ride']);
    for (const b of build) expect(b.y).toBeGreaterThanOrEqual(size.height - BAR_HEIGHT);
  });

  it.each(['build', 'score'] as const)('keeps %s targets at least 64 px and inside the screen', (screen) => {
    for (const { x, y, width, height } of buttonLayout(screen, size)) {
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(64);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(size.width);
      expect(y + height).toBeLessThanOrEqual(size.height);
    }
  });

  it('never overlaps targets', () => {
    build.slice(1).forEach((b, i) => {
      const left = build[i];
      expect(b.x).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0));
    });
  });

  it('hits the button under the finger', () => {
    for (const b of build) expect(hitButton(build, { x: b.x + b.width / 2, y: b.y + b.height / 2 })).toBe(b.id);
  });
});

describe('buttonLayout', () => {
  const size = { width: 844, height: 390 };

  it('shows only Build on the score screen and nothing during playback', () => {
    expect(buttonLayout('score', size).map((b) => b.id)).toEqual(['build']);
    expect(buttonLayout('playing', size)).toEqual([]);
  });

  it('hits nothing outside a target', () => {
    const [first] = buttonLayout('build', size);
    if (!first) throw new Error('expected buttons');
    expect(hitButton([first], { x: first.x - 1, y: first.y })).toBeUndefined();
    expect(hitButton([first], { x: first.x, y: first.y - 1 })).toBeUndefined();
    expect(hitButton([first], { x: first.x + first.width, y: first.y })).toBeUndefined();
    expect(hitButton([first], { x: first.x, y: first.y + first.height })).toBeUndefined();
  });
});
