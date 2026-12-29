import { describe, expect, it } from 'vitest';
import { LEVEL_NAMES, REWARD_NAMES, WORLD_NAMES, type LocalizedName } from './names';
import { WORLDS } from './worlds';

const complete = (name: LocalizedName | undefined): void => {
  expect(name?.pl.trim()).toBeTruthy();
  expect(name?.en.trim()).toBeTruthy();
};

describe('localised names', () => {
  it.each(WORLDS.map((world) => [world.id, world.name] as const))('names world %s in both languages', (id, plName) => {
    complete(WORLD_NAMES[id]);
    expect(WORLD_NAMES[id]?.pl).toBe(plName);
  });

  it.each(WORLDS.flatMap((world) => world.levels.map((level) => [level.id, level.name] as const)))(
    'names level %s in both languages',
    (id, plName) => {
      complete(LEVEL_NAMES[id]);
      expect(LEVEL_NAMES[id]?.pl).toBe(plName);
    },
  );

  it.each([
    ...new Set(WORLDS.flatMap((world) => world.levels.flatMap((level) => (level.reward ? [level.reward.id] : [])))),
  ])('names reward %s in both languages', (id) => {
    complete(REWARD_NAMES[id]);
  });

  it.each(['pl', 'en'] as const)('gives no two levels of any world the same %s name', (lang) => {
    const names = WORLDS.flatMap((world) => world.levels.map((level) => LEVEL_NAMES[level.id]?.[lang] ?? ''));
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it('names the ninth level of the rainbow Cloud Landing in both languages', () => {
    const level = WORLDS.find((world) => world.id === 'w4')?.levels[8];
    expect(level?.id).toBe('w4-l09');
    expect(LEVEL_NAMES['w4-l09']).toEqual({ pl: 'Lądowanie na chmurze', en: 'Cloud Landing' });
  });
});
