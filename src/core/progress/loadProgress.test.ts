import { describe, expect, it } from 'vitest';
import { loadProgress, type ProgressMigration } from './loadProgress';
import { freshProgress } from './schema';

const valid = {
  schemaVersion: 1,
  levels: { 'w1-l01': { stars: 2, bestScore: 410.5, attempts: 3 } },
  rewards: ['skin:czapka'],
};

describe('loadProgress', () => {
  it('returns fresh progress when nothing is stored', () => {
    expect(loadProgress(undefined)).toEqual({ progress: freshProgress(), status: 'fresh' });
    expect(loadProgress(null).status).toBe('fresh');
  });

  it('reads a valid current-version record as ok', () => {
    expect(loadProgress(valid)).toEqual({ progress: valid, status: 'ok' });
  });

  it('keeps entries for levels that no longer exist', () => {
    const raw = { ...valid, levels: { gone: { stars: 1, bestScore: 0, attempts: 0 } } };
    expect(loadProgress(raw).progress.levels).toHaveProperty('gone');
  });

  it.each([
    ['non-object', 'text'],
    ['array', []],
    ['missing version', { levels: {}, rewards: [] }],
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
      const r = loadProgress({ ...valid, schemaVersion: 2 });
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
