import { describe, expect, it } from 'vitest';
import { BUTTON_ICONS } from './icons';

describe('button icons', () => {
  it('does not give clear and undo the same icon', () => {
    expect(BUTTON_ICONS.clear).not.toBe(BUTTON_ICONS.undo);
  });

  it('gives every button with an icon its own icon', () => {
    const icons = Object.values(BUTTON_ICONS);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('leaves the result card buttons to their labels', () => {
    expect([BUTTON_ICONS.build, BUTTON_ICONS.levels, BUTTON_ICONS.next]).toEqual([undefined, undefined, undefined]);
  });
});
