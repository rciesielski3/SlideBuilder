import { describe, expect, it } from 'vitest';
import { loadProgress, type ProgressMigration } from './loadProgress';
import { freshProgress } from './schema';

const valid = {
  schemaVersion: 2,
  levels: { 'w1-l01': { stars: 2, bestScore: 410.5, attempts: 3 } },
  rewards: ['skin:czapka'],
  look: { hat: 'skin:czapka' },
  keyUnlocked: ['skin:cap'],
  packs: ['keys_1'],
};

const v1Save = {
  schemaVersion: 1,
  levels: {
    'w1-l01': { stars: 3, bestScore: 512.5, attempts: 4 },
    'w1-l02': { stars: 1, bestScore: 120, attempts: 7 },
    gone: { stars: 2, bestScore: 33, attempts: 1 },
  },
  rewards: ['skin:czapka', 'piece:bump'],
};

describe('loadProgress', () => {
  it('returns fresh progress when nothing is stored', () => {
    expect(loadProgress(undefined)).toEqual({ progress: freshProgress(), status: 'fresh' });
    expect(loadProgress(null).status).toBe('fresh');
  });

  it('reads a valid current-version record as ok', () => {
    expect(loadProgress(valid)).toEqual({ progress: valid, status: 'ok' });
  });

  it('keeps unknown ids and ignores unknown extra fields', () => {
    const raw = { ...valid, look: { hat: 'skin:zzz' }, packs: ['keys_99'], keyUnlocked: ['skin:zzz'], extra: { a: 1 } };
    const r = loadProgress(raw);
    expect(r.status).toBe('ok');
    expect(r.progress).toEqual({ ...valid, look: { hat: 'skin:zzz' }, packs: ['keys_99'], keyUnlocked: ['skin:zzz'] });
    expect(r.progress).not.toHaveProperty('extra');
  });

  it('keeps entries for levels that no longer exist', () => {
    const raw = { ...valid, levels: { gone: { stars: 1, bestScore: 0, attempts: 0 } } };
    expect(loadProgress(raw).progress.levels).toHaveProperty('gone');
  });

  it.each([
    ['non-object', 'text'],
    ['array', []],
    ['missing version', { levels: {}, rewards: [] }],
    ['keyUnlocked not an array', { ...valid, keyUnlocked: 'skin:x' }],
    ['non-string pack', { ...valid, packs: [1] }],
    ['fractional version', { ...valid, schemaVersion: 1.5 }],
    ['version 0', { ...valid, schemaVersion: 0 }],
    ['levels not an object', { ...valid, levels: [] }],
    ['rewards not an array', { ...valid, rewards: 'skin:x' }],
    ['non-string reward', { ...valid, rewards: [1] }],
    ['level not an object', { ...valid, levels: { a: 1 } }],
    ['stars 4', { ...valid, levels: { a: { stars: 4, bestScore: 0, attempts: 0 } } }],
    ['stars fractional', { ...valid, levels: { a: { stars: 1.5, bestScore: 0, attempts: 0 } } }],
    ['negative score', { ...valid, levels: { a: { stars: 1, bestScore: -1, attempts: 0 } } }],
    ['infinite score', { ...valid, levels: { a: { stars: 1, bestScore: Infinity, attempts: 0 } } }],
    ['fractional attempts', { ...valid, levels: { a: { stars: 1, bestScore: 0, attempts: 0.5 } } }],
    ['negative attempts', { ...valid, levels: { a: { stars: 1, bestScore: 0, attempts: -1 } } }],
  ])('treats %s as corrupt and starts fresh', (_name, raw) => {
    expect(loadProgress(raw)).toEqual({ progress: freshProgress(), status: 'corrupt' });
  });

  it.each([
    ['an array', []],
    ['a string', 'hat'],
    ['null', null],
  ])('treats look as empty when it is %s and keeps the rest of the save', (_name, look) => {
    const r = loadProgress({ ...valid, look });
    expect(r.status).toBe('ok');
    expect(r.progress).toEqual({ ...valid, look: {} });
  });

  it('drops look entries that are not strings and keeps the valid ones and the rest of the save', () => {
    const r = loadProgress({ ...valid, look: { hat: 1, top: 'skin:hoodie', hair: null, face: { a: 1 } } });
    expect(r.status).toBe('ok');
    expect(r.progress).toEqual({ ...valid, look: { top: 'skin:hoodie' } });
  });

  it('reads a current-version save without the key and look fields as ok with empty defaults', () => {
    const { progress, status } = loadProgress({ schemaVersion: 2, levels: {}, rewards: ['skin:cap'] });
    expect(status).toBe('ok');
    expect(progress).toMatchObject({ rewards: ['skin:cap'], look: {}, keyUnlocked: [], packs: [] });
  });

  describe('migration 1 -> 2', () => {
    it('keeps every star, best score, attempt and reward of a v1 save', () => {
      const r = loadProgress(v1Save);
      expect(r.status).toBe('migrated');
      expect(r.progress).toEqual({
        schemaVersion: 2,
        levels: v1Save.levels,
        rewards: ['skin:czapka', 'piece:bump'],
        look: {},
        keyUnlocked: [],
        packs: [],
      });
    });

    it('migrates an empty v1 save and drops stray v2 fields in it', () => {
      const r = loadProgress({ schemaVersion: 1, levels: {}, rewards: [], packs: ['keys_all'], look: { hat: 'x' } });
      expect(r.status).toBe('migrated');
      expect(r.progress).toEqual(freshProgress());
    });

    it('ignores unknown extra fields of a v1 save', () => {
      const r = loadProgress({ ...v1Save, extra: 1 });
      expect(r.status).toBe('migrated');
      expect(r.progress).not.toHaveProperty('extra');
      expect(r.progress.levels).toEqual(v1Save.levels);
    });

    it('does not mutate the input save', () => {
      const input = JSON.parse(JSON.stringify(v1Save)) as typeof v1Save;
      loadProgress(input);
      expect(input).toEqual(v1Save);
    });

    it('treats a v1 save with an invalid level entry as corrupt', () => {
      const bad = { ...v1Save, levels: { a: { stars: 4, bestScore: 1, attempts: 1 } } };
      expect(loadProgress(bad).status).toBe('corrupt');
    });

    it('still treats a malformed v1 save as corrupt', () => {
      expect(loadProgress({ ...v1Save, levels: 5 }).status).toBe('corrupt');
    });
  });

  describe('migrations', () => {
    const addBest: ProgressMigration = (o) => ({ ...o, levels: o.levels ?? {}, rewards: o.rewards ?? [] });
    const identity: ProgressMigration = (o) => o;
    const addTag: ProgressMigration = (o) => ({ ...o, rewards: [...(o.rewards as string[]), 'migrated'] });

    it('chains steps from an old version to the current one', () => {
      const old = { schemaVersion: 1 };
      const r = loadProgress(old, { 1: addBest, 2: addTag }, 3);
      expect(r.status).toBe('migrated');
      expect(r.progress.rewards).toEqual(['migrated']);
    });

    it('starts mid-chain for an intermediate version', () => {
      const r = loadProgress({ schemaVersion: 2, levels: {}, rewards: [] }, { 2: addTag }, 3);
      expect(r.status).toBe('migrated');
      expect(r.progress.rewards).toEqual(['migrated']);
    });

    it('treats a missing step as corrupt', () => {
      expect(loadProgress({ schemaVersion: 1, levels: {}, rewards: [] }, {}, 2).status).toBe('corrupt');
    });

    it('treats a throwing step as corrupt', () => {
      const boom: ProgressMigration = () => {
        throw new Error('bad');
      };
      expect(loadProgress({ schemaVersion: 1 }, { 1: boom }, 2).status).toBe('corrupt');
    });

    it('treats a migrated result that violates the schema as corrupt', () => {
      expect(loadProgress({ schemaVersion: 1 }, { 1: identity }, 2).status).toBe('corrupt');
    });
  });

  describe('future versions', () => {
    it('reports future so the adapter must not overwrite the stored copy', () => {
      const r = loadProgress({ ...valid, schemaVersion: 3 });
      expect(r.status).toBe('future');
      expect(r.progress.levels).toEqual(valid.levels);
    });

    it.each([valid, { schemaVersion: 9, levels: 'x' }, { schemaVersion: 9 }])(
      'never reports corrupt for a newer version',
      (raw) => {
        expect(loadProgress({ ...raw, schemaVersion: 9 }).status).toBe('future');
      },
    );

    it('falls back to fresh progress when the newer data is unreadable', () => {
      const r = loadProgress({ schemaVersion: 9, levels: 'x' });
      expect(r).toEqual({ progress: freshProgress(), status: 'future' });
    });
  });
});
