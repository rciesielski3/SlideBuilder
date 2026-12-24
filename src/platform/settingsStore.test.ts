import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreferencesLike } from './preferences';
import { PROGRESS_KEY } from './progressStore';
import { createSettingsStore, SETTINGS_KEY } from './settingsStore';

const fakePreferences = (stored?: string): PreferencesLike & { data: Map<string, string> } => {
  const data = new Map(stored === undefined ? [] : [[SETTINGS_KEY, stored]]);
  return {
    data,
    get: ({ key }) => Promise.resolve({ value: data.get(key) ?? null }),
    set: ({ key, value }): Promise<void> => {
      data.set(key, value);
      return Promise.resolve();
    },
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('settings store', () => {
  it('returns the saved language after a restart', async () => {
    const preferences = fakePreferences();
    await createSettingsStore(preferences).saveLocale('en');
    expect(await createSettingsStore(preferences).loadLocale()).toBe('en');
  });

  it('keeps settings apart from progress, so a reset cannot touch them', async () => {
    const preferences = fakePreferences();
    await createSettingsStore(preferences).saveLocale('pl');
    expect([...preferences.data.keys()]).toEqual([SETTINGS_KEY]);
    expect(SETTINGS_KEY).not.toBe(PROGRESS_KEY);
  });

  it.each([undefined, '', '{broken', 'null', '"en"', '[]', '{}', '{"locale":"de"}', '{"locale":1}'])(
    'has no choice for the stored value %j and does not write',
    async (stored) => {
      const preferences = fakePreferences(stored);
      const set = vi.spyOn(preferences, 'set');
      expect(await createSettingsStore(preferences).loadLocale()).toBeUndefined();
      expect(set).not.toHaveBeenCalled();
    },
  );

  it('never lets a storage failure reach the game or logs the value', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = createSettingsStore({
      get: () => Promise.reject(new Error('get')),
      set: () => Promise.reject(new Error('set')),
    });
    expect(await store.loadLocale()).toBeUndefined();
    await expect(store.saveLocale('en')).resolves.toBeUndefined();
    expect(warned.mock.calls).toEqual([['settings read failed'], ['settings save failed']]);
  });
});
