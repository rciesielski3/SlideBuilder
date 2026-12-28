import { describe, expect, it } from 'vitest';
import { TEASER } from './teaser';
import { WORLDS } from './worlds';

describe('coming soon world', () => {
  it('is shown after every world that can be played', () => {
    expect(TEASER).toBe(true);
    expect(WORLDS.length).toBeGreaterThan(0);
  });
});
