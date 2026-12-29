import { describe, expect, it } from 'vitest';
import { DIFFICULTY_TARGETS, targetShare } from './difficulty';
import { WORLDS } from './worlds';

describe('difficulty targets', () => {
  it('cover every level of every world and never rise within a world', () => {
    for (const world of WORLDS) {
      const targets = DIFFICULTY_TARGETS[world.id] ?? [];
      expect(targets, world.id).toHaveLength(world.levels.length);
      expect(targets, world.id).toEqual([...targets].sort((a, b) => b - a));
    }
  });

  it('sets the winter targets the design names', () => {
    expect(DIFFICULTY_TARGETS.w3).toEqual([0.15, 0.12, 0.1, 0.08, 0.065, 0.05, 0.04, 0.03, 0.015, 0.01]);
  });

  it('sets the rainbow targets the design names', () => {
    expect(DIFFICULTY_TARGETS.w4).toEqual([0.18, 0.15, 0.12, 0.1, 0.08, 0.06, 0.05, 0.035, 0.02, 0.01]);
  });

  it('looks a level up by world id and index', () => {
    expect(targetShare('w1', 0)).toBe(0.4);
    expect(targetShare('w2', 0)).toBe(0.12);
    expect(targetShare('w2', 9)).toBe(0.01);
    expect(targetShare('w3', 0)).toBe(0.15);
    expect(targetShare('w3', 9)).toBe(0.01);
  });

  it('has no target for an unknown world or level', () => {
    expect(targetShare('w9', 0)).toBeUndefined();
    expect(targetShare('w1', 10)).toBeUndefined();
  });
});
