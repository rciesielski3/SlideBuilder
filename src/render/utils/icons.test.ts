import { describe, expect, it } from 'vitest';
import { BUTTON_ICONS } from './icons';

describe('button icons', () => {
  it('does not give undo and replay the same icon', () => {
    expect(BUTTON_ICONS.undo).not.toBe(BUTTON_ICONS.replay);
  });

  it('does not give clear and undo the same icon', () => {
    expect(BUTTON_ICONS.clear).not.toBe(BUTTON_ICONS.undo);
  });

  it('gives every button its own icon', () => {
    const icons = Object.values(BUTTON_ICONS);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
