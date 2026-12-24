import { describe, expect, it } from 'vitest';
import { WORLD_NAMES } from './names';
import { TEASER } from './teaser';
import { themeOf } from './themes';
import { WORLDS } from './worlds';

describe('coming soon world', () => {
  it('is not one of the worlds that can be played', () => {
    expect(WORLDS.map((w) => w.id)).not.toContain(TEASER?.id);
  });

  it('has a theme and a name in both languages', () => {
    expect(TEASER).toBeDefined();
    const id = TEASER?.id ?? '';
    expect(() => themeOf(TEASER?.theme ?? '')).not.toThrow();
    expect(WORLD_NAMES[id]?.pl.trim()).toBeTruthy();
    expect(WORLD_NAMES[id]?.en.trim()).toBeTruthy();
  });
});
