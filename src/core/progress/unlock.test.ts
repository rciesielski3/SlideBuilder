import { describe, expect, it } from 'vitest';
import type { LevelDef, WorldDef } from '../levels';
import { freshProgress, type Progress, type StarCount } from './schema';
import {
  entryLevel,
  isLevelUnlocked,
  isWorldUnlocked,
  levelStars,
  maxStars,
  missingStars,
  newlyUnlockedWorlds,
  nextLevel,
  totalStars,
} from './unlock';

const lvl = (id: string): LevelDef => ({
  id,
  name: id,
  budget: 3,
  stars: [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minScore', value: 100 }],
  reference: [],
});

const world = (id: string, order: number, minStars: number, count: number): WorldDef => ({
  schemaVersion: 1,
  id,
  order,
  name: id,
  theme: id,
  pieces: ['straight'],
  unlock: { minStars },
  levels: Array.from({ length: count }, (_, i) => lvl(`${id}-${String(i)}`)),
});

const progressOf = (stars: Record<string, StarCount>): Progress => ({
  ...freshProgress(),
  levels: Object.fromEntries(Object.entries(stars).map(([id, s]) => [id, { stars: s, bestScore: 0, attempts: 1 }])),
});

const w1 = world('a', 0, 0, 6);
const w2 = world('b', 1, 16, 2);
const w3 = world('c', 2, 20, 1);
const worlds = [w1, w2, w3];

const w1Stars = (total: number): Progress => {
  const stars: Record<string, StarCount> = {};
  let left = total;
  for (const l of w1.levels) {
    const s = Math.min(3, left) as StarCount;
    stars[l.id] = s;
    left -= s;
  }
  return progressOf(stars);
};

describe('isLevelUnlocked', () => {
  it('unlocks the first level of an unlocked world', () => {
    expect(isLevelUnlocked(worlds, 'a', 0, freshProgress())).toBe(true);
  });

  it('unlocks level n+1 only when level n has at least one star', () => {
    expect(isLevelUnlocked(worlds, 'a', 1, freshProgress())).toBe(false);
    expect(isLevelUnlocked(worlds, 'a', 1, progressOf({ 'a-0': 0 }))).toBe(false);
    expect(isLevelUnlocked(worlds, 'a', 1, progressOf({ 'a-0': 1 }))).toBe(true);
    expect(isLevelUnlocked(worlds, 'a', 2, progressOf({ 'a-0': 3 }))).toBe(false);
  });

  it('keeps every level of a locked world locked', () => {
    const p = progressOf({ 'b-0': 3 });
    expect(isLevelUnlocked(worlds, 'b', 0, w1Stars(15))).toBe(false);
    expect(isLevelUnlocked(worlds, 'b', 1, { ...w1Stars(15), levels: { ...w1Stars(15).levels, ...p.levels } })).toBe(
      false,
    );
    expect(isLevelUnlocked(worlds, 'b', 0, w1Stars(16))).toBe(true);
  });

  it('rejects indices outside the world and unknown worlds', () => {
    expect(isLevelUnlocked(worlds, 'a', -1, freshProgress())).toBe(false);
    expect(isLevelUnlocked(worlds, 'a', 6, w1Stars(18))).toBe(false);
    expect(isLevelUnlocked(worlds, 'zzz', 0, w1Stars(18))).toBe(false);
  });
});

describe('isWorldUnlocked', () => {
  it('unlocks a world with minStars 0 without progress', () => {
    expect(isWorldUnlocked(worlds, 'a', freshProgress())).toBe(true);
  });

  it('stays locked at 15 stars and unlocks at 16 with minStars 16', () => {
    expect(isWorldUnlocked(worlds, 'b', w1Stars(15))).toBe(false);
    expect(isWorldUnlocked(worlds, 'b', w1Stars(16))).toBe(true);
  });

  it('sums stars across all earlier worlds', () => {
    const withB = (a: number, b: number): Progress => {
      const base = w1Stars(a);
      return {
        ...base,
        levels: {
          ...base.levels,
          ...progressOf({ 'b-0': Math.min(3, b) as StarCount, 'b-1': Math.max(0, b - 3) as StarCount }).levels,
        },
      };
    };
    expect(isWorldUnlocked(worlds, 'c', withB(17, 2))).toBe(false);
    expect(isWorldUnlocked(worlds, 'c', withB(18, 2))).toBe(true);
  });

  it('ignores stars from the same or later worlds', () => {
    expect(isWorldUnlocked(worlds, 'b', progressOf({ 'b-0': 3, 'b-1': 3, 'c-0': 3 }))).toBe(false);
  });

  it('uses world order, not array position', () => {
    const shuffled = [w2, w1];
    expect(isWorldUnlocked(shuffled, 'b', w1Stars(15))).toBe(false);
    expect(isWorldUnlocked(shuffled, 'b', w1Stars(16))).toBe(true);
    expect(isWorldUnlocked(shuffled, 'a', freshProgress())).toBe(true);
  });

  it('is locked for an unknown world', () => {
    expect(isWorldUnlocked(worlds, 'zzz', w1Stars(18))).toBe(false);
  });
});

describe('missingStars', () => {
  it('reports the shortfall and floors at zero', () => {
    expect(missingStars(worlds, 'b', w1Stars(15))).toBe(1);
    expect(missingStars(worlds, 'b', freshProgress())).toBe(16);
    expect(missingStars(worlds, 'b', w1Stars(18))).toBe(0);
  });
});

describe('totalStars', () => {
  const p = progressOf({ 'a-0': 3, 'a-1': 2, gone: 3 });

  it('ignores entries absent from the given worlds', () => {
    expect(totalStars(p, worlds)).toBe(5);
  });

  it('counts only the given worlds', () => {
    expect(totalStars(p, [w2])).toBe(0);
  });
});

describe('nextLevel', () => {
  it('returns the following level of the world once it is unlocked', () => {
    const ref = { worldId: 'a', levelIndex: 0 };
    expect(nextLevel(worlds, ref, freshProgress())).toBeUndefined();
    expect(nextLevel(worlds, ref, progressOf({ 'a-0': 1 }))).toEqual({ worldId: 'a', levelIndex: 1 });
  });

  it('stops at the last level of a world', () => {
    expect(nextLevel(worlds, { worldId: 'a', levelIndex: 5 }, w1Stars(18))).toBeUndefined();
  });
});

describe('entryLevel', () => {
  it('starts at the first level without progress', () => {
    expect(entryLevel(worlds, freshProgress())).toEqual({ worldId: 'a', levelIndex: 0 });
  });

  it('picks the first unlocked level that is not at three stars', () => {
    expect(entryLevel(worlds, progressOf({ 'a-0': 3, 'a-1': 2, 'a-2': 3 }))).toEqual({ worldId: 'a', levelIndex: 1 });
    expect(entryLevel(worlds, progressOf({ 'a-0': 3, 'a-1': 1 }))).toEqual({ worldId: 'a', levelIndex: 1 });
  });

  it('moves on to the next world when every level before it is at three stars', () => {
    expect(entryLevel(worlds, w1Stars(18))).toEqual({ worldId: 'b', levelIndex: 0 });
  });

  it('falls back to the first level when everything is at three stars', () => {
    const all = progressOf(
      Object.fromEntries(worlds.flatMap((w) => w.levels.map((l): [string, StarCount] => [l.id, 3]))),
    );
    expect(entryLevel(worlds, all)).toEqual({ worldId: 'a', levelIndex: 0 });
  });
});

describe('star counts for the menus', () => {
  it('reads the stars of one level and treats an unplayed level as zero', () => {
    const progress = progressOf({ 'a-0': 2 });
    expect(levelStars(progress, 'a-0')).toBe(2);
    expect(levelStars(progress, 'a-1')).toBe(0);
  });

  it('caps a world at three stars per level', () => {
    expect(maxStars(w1)).toBe(18);
    expect(maxStars(w2)).toBe(6);
  });

  it('counts only the stars of the given worlds', () => {
    const progress = progressOf({ 'a-0': 3, 'b-0': 1 });
    expect(totalStars(progress, [w1])).toBe(3);
    expect(totalStars(progress, worlds)).toBe(4);
  });
});

describe('newlyUnlockedWorlds', () => {
  const worlds = [w1, w2];
  const stars = (n: number): Progress =>
    progressOf(Object.fromEntries(Array.from({ length: n }, (_, i) => [`a-${String(i)}`, 1])));

  it('names a world once its star threshold is crossed, not one star earlier', () => {
    expect(
      newlyUnlockedWorlds(
        worlds,
        progressOf({ 'a-0': 3 }),
        progressOf({ 'a-0': 3, 'a-1': 3, 'a-2': 3, 'a-3': 3, 'a-4': 3, 'a-5': 1 }),
      ),
    ).toEqual([w2]);
    expect(
      newlyUnlockedWorlds(worlds, stars(0), progressOf({ 'a-0': 3, 'a-1': 3, 'a-2': 3, 'a-3': 3, 'a-4': 3 })),
    ).toEqual([]);
  });

  it('does not repeat a world that was already open', () => {
    const open = progressOf({ 'a-0': 3, 'a-1': 3, 'a-2': 3, 'a-3': 3, 'a-4': 3, 'a-5': 1 });
    expect(newlyUnlockedWorlds(worlds, open, open)).toEqual([]);
  });

  it('never announces a world that needs no stars', () => {
    expect(newlyUnlockedWorlds(worlds, stars(0), stars(1))).toEqual([]);
  });
});
