import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const take = (seed: number): number[] => Array.from({ length: 100 }, createRng(seed));

describe('createRng', () => {
  it('repeats the sequence for the same seed', () => {
    expect(take(7)).toEqual(take(7));
  });

  it('gives a different sequence for another seed', () => {
    expect(take(7)).not.toEqual(take(8));
  });

  it('stays within [0, 1)', () => {
    expect(take(7).every((n) => n >= 0 && n < 1)).toBe(true);
  });
});
