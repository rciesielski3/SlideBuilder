import { describe, expect, it } from 'vitest';
import { BUTTON_ICONS } from './icons';

describe('button icons', () => {
  it('does not give clear and undo the same icon', () => {
    expect(BUTTON_ICONS.clear).not.toBe(BUTTON_ICONS.undo);
  });

  it('gives every button its own icon, but Next carries the Ride triangle', () => {
    const { next, ...rest } = BUTTON_ICONS;
    const icons = Object.values(rest);
    expect(new Set(icons).size).toBe(icons.length);
    expect(next).toBe(BUTTON_ICONS.ride);
  });

  it('puts a grid on Levels, a pencil on Fix track and a chevron on Back, as in B4', () => {
    expect([BUTTON_ICONS.levels, BUTTON_ICONS.build, BUTTON_ICONS.back]).toEqual(['grid', 'edit', 'back']);
  });

  it('draws no shirt and no gear on any button, as B4 has neither', () => {
    expect(new Set(Object.values(BUTTON_ICONS))).toEqual(
      new Set(['straight', 'curve-down', 'curve-up', 'bump', 'undo', 'trash', 'play', 'grid', 'edit', 'back']),
    );
  });
});
