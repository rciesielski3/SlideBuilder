import { describe, expect, it } from 'vitest';
import { keyExtent } from '../ui/keyShape';
import { keyArtAt, pictureArtAt } from './keysLayout';
import type { Rect } from './layout';

const ARTS: readonly Rect[] = [
  { x: 10, y: 20, width: 150, height: 40 },
  { x: 10, y: 20, width: 140, height: 34 },
  { x: 0, y: 0, width: 120, height: 34 },
];

describe('key art', () => {
  it('stands one key in the middle of the art', () => {
    const [only] = keyArtAt(ARTS[0] ?? { x: 0, y: 0, width: 0, height: 0 }, 1);
    const { left, right } = keyExtent(only?.scale ?? 1);
    expect((only?.at.x ?? 0) - left + (left + right) / 2).toBeCloseTo(85, 5);
  });

  it('keeps whole keys apart and inside the art, whatever the room', () => {
    for (const art of ARTS) {
      const keys = keyArtAt(art, 3);
      for (const [i, key] of keys.entries()) {
        const { left, right, up, down } = keyExtent(key.scale);
        expect(key.at.x - left).toBeGreaterThanOrEqual(art.x);
        expect(key.at.x + right).toBeLessThanOrEqual(art.x + art.width);
        expect(key.at.y - up).toBeGreaterThanOrEqual(art.y);
        expect(key.at.y + down).toBeLessThanOrEqual(art.y + art.height);
        const next = keys[i + 1];
        if (next) expect(next.at.x - key.at.x, 'pitch').toBeGreaterThanOrEqual(left + right);
      }
    }
  });
});

describe('picture art', () => {
  it('stands the pictures side by side, apart, inside the art', () => {
    for (const art of ARTS) {
      const rects = pictureArtAt(art, 3);
      for (const [i, rect] of rects.entries()) {
        expect(rect.x).toBeGreaterThanOrEqual(art.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(art.x + art.width);
        expect(rect.y).toBeGreaterThanOrEqual(art.y);
        expect(rect.y + rect.height).toBeLessThanOrEqual(art.y + art.height);
        const next = rects[i + 1];
        if (next) expect(next.x).toBeGreaterThan(rect.x + rect.width);
      }
    }
  });
});
