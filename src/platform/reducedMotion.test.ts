import { describe, expect, it } from 'vitest';
import { prefersReducedMotion } from './reducedMotion';

describe('prefersReducedMotion', () => {
  it('asks the reduce-motion media query', () => {
    const queries: string[] = [];
    const host = {
      matchMedia: (query: string): { matches: boolean } => {
        queries.push(query);
        return { matches: true };
      },
    };
    expect(prefersReducedMotion(host)).toBe(true);
    expect(queries).toEqual(['(prefers-reduced-motion: reduce)']);
  });

  it('is false when the query does not match', () => {
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: false }) })).toBe(false);
  });

  it('is false where the host has no matchMedia', () => {
    expect(prefersReducedMotion({})).toBe(false);
  });
});
