import { describe, expect, it, vi } from 'vitest';
import { PROGRESS_SCHEMA_VERSION, freshProgress, type Progress } from '../core/progress';
import { PROGRESS_CORRUPT_KEY, PROGRESS_KEY, createProgressStore } from './progressStore';
import type { PreferencesLike } from './preferences';

type FakePrefs = PreferencesLike & { data: Map<string, string> };

const fakePrefs = (data = new Map<string, string>()): FakePrefs => ({
  data,
  get: ({ key }) => Promise.resolve({ value: data.get(key) ?? null }),
  set: ({ key, value }): Promise<void> => {
    data.set(key, value);
    return Promise.resolve();
  },
});

const sample: Progress = {
  ...freshProgress(),
  levels: { 'w1-1': { stars: 2, bestScore: 120, attempts: 3 } },
  rewards: ['hat'],
};

describe('progressStore', () => {
  it('returns fresh progress when nothing is stored', async () => {
    const store = createProgressStore(fakePrefs());
    expect((await store.loadStoredProgress()).progress).toEqual(freshProgress());
    expect((await store.loadStoredProgress()).status).toBe('fresh');
  });

  it('round-trips saved progress', async () => {
    const store = createProgressStore(fakePrefs());
    await store.save(sample);
    expect((await store.loadStoredProgress()).progress).toEqual(sample);
  });

  it('restores progress in a new store over the same storage', async () => {
    const prefs = fakePrefs();
    await createProgressStore(prefs).save(sample);
    const loaded = await createProgressStore(prefs).loadStoredProgress();
    expect(loaded).toEqual({ progress: sample, status: 'ok' });
  });

  it('loads a stored v1 save as v2 without losing progress and without rewriting it', async () => {
    const v1 = JSON.stringify({
      schemaVersion: 1,
      levels: { 'w1-1': { stars: 3, bestScore: 250, attempts: 5 } },
      rewards: ['hat'],
    });
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, v1]]));
    const loaded = await createProgressStore(prefs).loadStoredProgress();
    expect(loaded.status).toBe('migrated');
    expect(loaded.progress).toEqual({
      schemaVersion: 2,
      levels: { 'w1-1': { stars: 3, bestScore: 250, attempts: 5 } },
      rewards: ['hat'],
      look: {},
      keyUnlocked: [],
      packs: [],
    });
    expect(prefs.data.get(PROGRESS_KEY)).toBe(v1);
    expect(prefs.data.has(PROGRESS_CORRUPT_KEY)).toBe(false);
  });

  it('saves a migrated v1 save as v2 and reloads it unchanged', async () => {
    const prefs = fakePrefs(
      new Map([[PROGRESS_KEY, JSON.stringify({ schemaVersion: 1, levels: {}, rewards: ['hat'] })]]),
    );
    const store = createProgressStore(prefs);
    const { progress } = await store.loadStoredProgress();
    await store.save(progress);
    expect(JSON.parse(prefs.data.get(PROGRESS_KEY) ?? '')).toMatchObject({ schemaVersion: 2 });
    expect(await createProgressStore(prefs).loadStoredProgress()).toEqual({ progress, status: 'ok' });
  });

  it('backs up unparseable data to the corrupt key without deleting the original', async () => {
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, '{broken']]));
    const loaded = await createProgressStore(prefs).loadStoredProgress();
    expect(loaded.status).toBe('corrupt');
    expect(loaded.progress).toEqual(freshProgress());
    expect(prefs.data.get(PROGRESS_CORRUPT_KEY)).toBe('{broken');
    expect(prefs.data.get(PROGRESS_KEY)).toBe('{broken');
  });

  it('backs up schema-invalid data as corrupt', async () => {
    const raw = JSON.stringify({ schemaVersion: PROGRESS_SCHEMA_VERSION, levels: 5, rewards: [] });
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, raw]]));
    expect((await createProgressStore(prefs).loadStoredProgress()).status).toBe('corrupt');
    expect(prefs.data.get(PROGRESS_CORRUPT_KEY)).toBe(raw);
  });

  it('allows saving after a corrupt load has been backed up', async () => {
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, '{broken']]));
    const store = createProgressStore(prefs);
    await store.loadStoredProgress();
    await store.save(sample);
    expect(JSON.parse(prefs.data.get(PROGRESS_KEY) ?? '')).toEqual(sample);
    expect(prefs.data.get(PROGRESS_CORRUPT_KEY)).toBe('{broken');
  });

  it('does not overwrite data from a newer app version (downgrade keeps progress)', async () => {
    const future = JSON.stringify({ schemaVersion: PROGRESS_SCHEMA_VERSION + 1, levels: {}, rewards: [], extra: 1 });
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, future]]));
    const store = createProgressStore(prefs);
    expect((await store.loadStoredProgress()).status).toBe('future');
    await store.save(sample);
    expect(prefs.data.get(PROGRESS_KEY)).toBe(future);
  });

  it('does not throw when saving fails and succeeds on the next save', async () => {
    const prefs = fakePrefs();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const set = vi.spyOn(prefs, 'set').mockRejectedValueOnce(new Error('disk full'));
    const store = createProgressStore(prefs);
    await expect(store.save(sample)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('progress save failed');
    await store.save(sample);
    expect(set).toHaveBeenCalledTimes(2);
    expect((await store.loadStoredProgress()).progress).toEqual(sample);
    warn.mockRestore();
  });

  it('does not overwrite stored data when the read failed', async () => {
    const prefs = fakePrefs();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(prefs, 'get').mockRejectedValueOnce(new Error('io'));
    const store = createProgressStore(prefs);
    expect((await store.loadStoredProgress()).status).toBe('fresh');
    await store.save(sample);
    expect(prefs.data.has(PROGRESS_KEY)).toBe(false);
    warn.mockRestore();
  });

  it('keeps the original key untouched when the corrupt backup cannot be written', async () => {
    const prefs = fakePrefs(new Map([[PROGRESS_KEY, '{broken']]));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(prefs, 'set').mockRejectedValueOnce(new Error('io'));
    const store = createProgressStore(prefs);
    expect(await store.loadStoredProgress()).toEqual({ progress: freshProgress(), status: 'corrupt' });
    await store.save(sample);
    expect(prefs.data.get(PROGRESS_KEY)).toBe('{broken');
    warn.mockRestore();
  });
});
