import { describe, expect, it } from 'vitest';
import { KEY_REACH } from './items';
import { keyExtent, keyParts } from './keyShape';

describe('key shape', () => {
  it('reaches further to the left, where the ring is, than to the right', () => {
    expect(KEY_REACH.left).toBeGreaterThan(KEY_REACH.right);
    expect(KEY_REACH).toEqual(keyExtent(1));
  });

  it('shrinks in step with the scale', () => {
    const half = keyExtent(0.5);
    expect(half.left).toBeLessThanOrEqual(KEY_REACH.left / 2 + 0.5);
    expect(half.right).toBeLessThanOrEqual(KEY_REACH.right / 2 + 0.5);
  });

  it('has a shaft that starts inside the ring and two teeth', () => {
    const { ring, bars } = keyParts({ x: 0, y: 0 }, 1);
    expect(bars).toHaveLength(3);
    const [shaft] = bars;
    expect(Math.hypot((shaft?.from.x ?? 0) - ring.at.x, (shaft?.from.y ?? 0) - ring.at.y)).toBeLessThan(
      ring.radius + 1,
    );
    expect(bars.slice(1).every((tooth) => tooth.roundStart)).toBe(true);
  });
});
