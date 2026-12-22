import { describe, expect, it } from 'vitest';
import { parseWorld, validateWorlds, type WorldMigration } from './parseWorld';

const level4 = {
  id: 'w1-l04',
  name: 'Pierwszy hop',
  budget: 5,
  stars: [{ type: 'finish' }, { type: 'minHops', value: 1 }, { type: 'minScore', value: 430 }],
  reference: ['bump', 'bump', 'straight', 'bump', 'bump'],
};

const world = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  schemaVersion: 1,
  id: 'w1',
  order: 1,
  name: 'Plac zabaw',
  theme: 'playground',
  pieces: ['straight', 'curve-down', 'curve-up', 'bump'],
  unlock: { minStars: 0 },
  levels: [level4],
  ...over,
});

const withLevel = (over: Record<string, unknown>): Record<string, unknown> =>
  world({ levels: [{ ...level4, ...over }] });

const rejects = (json: unknown, path: string): void => {
  expect(() => parseWorld(json)).toThrow(path);
};

describe('parseWorld', () => {
  it('accepts the plan example level', () => {
    const w = parseWorld(world());
    expect(w.levels[0]?.id).toBe('w1-l04');
    expect(w.levels[0]?.reference).toHaveLength(5);
  });

  it('accepts level physics, start, reward, maxTime as second star and level pieces', () => {
    const w = parseWorld(
      withLevel({
        physics: { frictionScale: 1.5 },
        start: { startHeadingDeg: 5, startSpeed: 2 },
        reward: { kind: 'piece', id: 'bump', when: 'threeStars' },
        pieces: ['bump', 'straight'],
        stars: [{ type: 'finish' }, { type: 'maxTime', value: 9 }, { type: 'minScore', value: 100 }],
      }),
    );
    expect(w.levels[0]?.physics).toEqual({ frictionScale: 1.5 });
    expect(w.levels[0]?.stars[1]).toEqual({ type: 'maxTime', value: 9 });
  });

  it('accepts a skin reward and world physics', () => {
    const w = parseWorld({
      ...withLevel({ reward: { kind: 'skin', id: 'hat', when: 'complete' } }),
      physics: { gravityScale: 2, dragScale: 0.5 },
    });
    expect(w.physics).toEqual({ gravityScale: 2, dragScale: 0.5 });
  });

  it('rejects non-object input', () => {
    rejects(null, 'world: expected object');
    rejects([], 'world: expected object');
  });

  it('rejects an unknown newer schemaVersion', () => {
    rejects(world({ schemaVersion: 2 }), 'schemaVersion');
  });
  it('rejects a missing or invalid schemaVersion', () => {
    rejects(world({ schemaVersion: undefined }), 'schemaVersion');
    rejects(world({ schemaVersion: 0 }), 'schemaVersion');
  });

  it('rejects empty levels', () => {
    rejects(world({ levels: [] }), 'levels:');
  });
  it('rejects missing fields with their path', () => {
    rejects(world({ id: '' }), 'id:');
    rejects(world({ name: 1 }), 'name:');
    rejects(world({ theme: undefined }), 'theme:');
    rejects(world({ order: 1.5 }), 'order:');
    rejects(world({ levels: 'x' }), 'levels:');
    rejects(world({ unlock: 3 }), 'unlock:');
  });

  it('rejects invalid unlock.minStars', () => {
    rejects(world({ unlock: { minStars: -1 } }), 'unlock.minStars');
    rejects(world({ unlock: { minStars: 1.5 } }), 'unlock.minStars');
  });

  it('rejects unknown world piece kinds', () => {
    rejects(world({ pieces: ['straight', 'loop'] }), 'pieces[1]');
  });

  it('rejects budget outside 1..MAX_PIECES or non-integer', () => {
    rejects(withLevel({ budget: 0 }), 'levels[0].budget');
    rejects(withLevel({ budget: 13 }), 'levels[0].budget');
    rejects(withLevel({ budget: 2.5 }), 'levels[0].budget');
  });

  it('rejects level pieces outside the world pieces', () => {
    rejects(
      world({ pieces: ['straight', 'bump'], levels: [{ ...level4, pieces: ['curve-up'] }] }),
      'levels[0].pieces[0]',
    );
  });

  it('rejects reference longer than budget', () => {
    rejects(withLevel({ budget: 2 }), 'levels[0].reference');
  });

  it('rejects a reference exactly one piece over budget and accepts it at budget', () => {
    rejects(withLevel({ budget: 4 }), 'levels[0].reference: longer than budget 4');
    expect(parseWorld(withLevel({ budget: 5 })).levels[0]?.budget).toBe(5);
  });

  it('accepts budget at the 1 and MAX_PIECES bounds', () => {
    expect(parseWorld(withLevel({ budget: 12 })).levels[0]?.budget).toBe(12);
    expect(parseWorld(withLevel({ budget: 1, reference: ['bump'] })).levels[0]?.budget).toBe(1);
  });

  it('rejects reference pieces not allowed in the level', () => {
    rejects(withLevel({ pieces: ['bump'] }), 'levels[0].reference[2]');
  });

  it('rejects unknown reference piece kinds', () => {
    rejects(withLevel({ reference: ['bump', 'zip'] }), 'levels[0].reference[1]');
  });

  it('rejects duplicate level ids within a world', () => {
    rejects(world({ levels: [level4, level4] }), 'levels[1].id');
  });

  it('rejects stars that are not three goals', () => {
    rejects(withLevel({ stars: [] }), 'levels[0].stars');
    rejects(withLevel({ stars: 1 }), 'levels[0].stars');
  });

  it('rejects stars[0] other than finish', () => {
    rejects(
      withLevel({
        stars: [{ type: 'landOnFeet' }, { type: 'minHops', value: 1 }, { type: 'minScore', value: 5 }],
      }),
      'levels[0].stars[0]',
    );
  });

  it('rejects stars[2] other than minScore', () => {
    rejects(
      withLevel({
        stars: [{ type: 'finish' }, { type: 'minHops', value: 1 }, { type: 'landOnFeet' }],
      }),
      'levels[0].stars[2]',
    );
  });

  it('rejects finish or minScore as stars[1]', () => {
    for (const g of [{ type: 'finish' }, { type: 'minScore', value: 3 }]) {
      rejects(withLevel({ stars: [{ type: 'finish' }, g, { type: 'minScore', value: 5 }] }), 'levels[0].stars[1]');
    }
  });

  it('rejects unknown goal types and non-object goals', () => {
    rejects(
      withLevel({ stars: [{ type: 'finish' }, { type: 'fly', value: 1 }, { type: 'minScore', value: 5 }] }),
      'levels[0].stars[1].type',
    );
    rejects(
      withLevel({ stars: [{ type: 'finish' }, { value: 1 }, { type: 'minScore', value: 5 }] }),
      'levels[0].stars[1].type',
    );
    rejects(withLevel({ stars: [{ type: 'finish' }, 3, { type: 'minScore', value: 5 }] }), 'levels[0].stars[1]');
  });

  it('rejects goal values that are not finite and positive', () => {
    for (const value of [0, -1, Infinity, NaN, '3', undefined]) {
      rejects(
        withLevel({ stars: [{ type: 'finish' }, { type: 'maxTime', value }, { type: 'minScore', value: 5 }] }),
        'levels[0].stars[1].value',
      );
    }
    rejects(
      withLevel({ stars: [{ type: 'finish' }, { type: 'minHops', value: 1 }, { type: 'minScore', value: 0 }] }),
      'levels[0].stars[2].value',
    );
  });

  it('rejects level physics scales outside 0.5..2', () => {
    rejects(withLevel({ physics: { gravityScale: 0.4 } }), 'levels[0].physics.gravityScale');
    rejects(withLevel({ physics: { dragScale: 2.1 } }), 'levels[0].physics.dragScale');
  });

  it('rejects world physics scales outside 0.5..2', () => {
    rejects(world({ physics: { frictionScale: 3 } }), 'physics.frictionScale');
    rejects(world({ physics: { frictionScale: 'a' } }), 'physics.frictionScale');
  });

  it('rejects unknown physics fields and non-object physics', () => {
    rejects(world({ physics: { wind: 1 } }), 'physics.wind');
    rejects(world({ physics: 3 }), 'physics:');
  });

  it('rejects invalid reward kind, when and piece id', () => {
    rejects(withLevel({ reward: { kind: 'coin', id: 'x', when: 'complete' } }), 'levels[0].reward.kind');
    rejects(withLevel({ reward: { kind: 'skin', id: 'x', when: 'never' } }), 'levels[0].reward.when');
    rejects(withLevel({ reward: { kind: 'piece', id: 'warp', when: 'complete' } }), 'levels[0].reward.id');
    rejects(withLevel({ reward: { kind: 'skin', id: '', when: 'complete' } }), 'levels[0].reward.id');
  });

  it('rejects invalid start fields', () => {
    rejects(withLevel({ start: { startSpeed: -1 } }), 'levels[0].start.startSpeed');
    rejects(withLevel({ start: { startHeadingDeg: 'a' } }), 'levels[0].start.startHeadingDeg');
  });
});

describe('world schema migration', () => {
  const old = (): Record<string, unknown> => ({ ...world({ theme: undefined }), schemaVersion: 1 });
  const chain: Record<number, WorldMigration> = {
    ['1']: (j) => ({ ...j, theme: 'from-v1' }),
    ['2']: (j) => ({ ...j, name: `${String(j.name)}+v2` }),
  };

  it('applies each migration step in order up to the current version', () => {
    const w = parseWorld(old(), chain, 3);
    expect(w.theme).toBe('from-v1');
    expect(w.name).toBe('Plac zabaw+v2');
  });

  it('rejects an older version with no migration step', () => {
    expect(() => parseWorld(old(), {}, 2)).toThrow('schemaVersion: no migration from version 1');
  });

  it('rejects a version newer than current', () => {
    expect(() => parseWorld({ ...old(), schemaVersion: 4 }, chain, 3)).toThrow('schemaVersion');
  });
});

describe('validateWorlds', () => {
  const a = parseWorld(world());
  const b = parseWorld(world({ id: 'w2', order: 2, levels: [{ ...level4, id: 'w2-l01' }] }));

  it('accepts distinct orders and level ids', () => {
    expect(() => {
      validateWorlds([a, b]);
    }).not.toThrow();
  });

  it('rejects duplicate world order', () => {
    expect(() => {
      validateWorlds([a, { ...b, order: 1 }]);
    }).toThrow('worlds[1].order');
  });

  it('rejects level ids repeated across worlds', () => {
    expect(() => {
      validateWorlds([a, { ...b, levels: a.levels }]);
    }).toThrow('worlds[1].levels[0].id');
  });
});
