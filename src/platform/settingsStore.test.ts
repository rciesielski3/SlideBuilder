import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreferencesLike } from './preferences';
import { PROGRESS_KEY } from './progressStore';
import { createSettingsStore, DEFAULT_SETTINGS, SETTINGS_KEY } from './settingsStore';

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

const slowPreferences = (stored?: string, delayMs = 5): ReturnType<typeof fakePreferences> => {
  const inner = fakePreferences(stored);
  const wait = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));
  return {
    data: inner.data,
    get: async (options): Promise<{ value: string | null }> => {
      await wait();
      return inner.get(options);
    },
    set: async (options): Promise<void> => {
      await wait();
      return inner.set(options);
    },
  };
};

const storedRecord = (preferences: { data: Map<string, string> }): unknown =>
  JSON.parse(preferences.data.get(SETTINGS_KEY) ?? 'null');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('settings store', () => {
  it('returns the saved language after a restart', async () => {
    const preferences = fakePreferences();
    await createSettingsStore(preferences).saveLocale('en');
    expect(await createSettingsStore(preferences).load()).toEqual({ ...DEFAULT_SETTINGS, locale: 'en' });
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
      expect((await createSettingsStore(preferences).load()).locale).toBeUndefined();
      expect(set).not.toHaveBeenCalled();
    },
  );

  it('loads the old language-only record with sound and vibration on', async () => {
    const settings = await createSettingsStore(fakePreferences('{"locale":"pl"}')).load();
    expect(settings).toEqual({ locale: 'pl', sound: true, vibration: true });
  });

  it('loads defaults when nothing is stored', async () => {
    expect(await createSettingsStore(fakePreferences()).load()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({ sound: true, vibration: true });
  });

  it('keeps sound and vibration when the language changes', async () => {
    const preferences = fakePreferences('{"locale":"pl","sound":false,"vibration":false}');
    const store = createSettingsStore(preferences);
    await store.saveLocale('en');
    expect(await store.load()).toEqual({ locale: 'en', sound: false, vibration: false });
  });

  it('keeps the language when sound and vibration change', async () => {
    const preferences = fakePreferences('{"locale":"pl"}');
    const store = createSettingsStore(preferences);
    await store.save({ sound: false });
    await store.save({ vibration: false });
    expect(await store.load()).toEqual({ locale: 'pl', sound: false, vibration: false });
  });

  it('keeps stored sound when the language is saved over an old-shaped record', async () => {
    const preferences = fakePreferences('{"locale":"pl","sound":false}');
    await createSettingsStore(preferences).saveLocale('en');
    expect(storedRecord(preferences)).toMatchObject({ locale: 'en', sound: false });
  });

  it.each([
    [undefined, {}],
    ['', {}],
    ['{broken', {}],
    ['null', {}],
    ['"en"', {}],
    ['[]', {}],
    ['{}', {}],
    ['{"locale":"de","sound":"no","vibration":0}', {}],
    ['{"locale":"en","sound":false,"vibration":"x"}', { locale: 'en', sound: false }],
  ])('loads defaults for invalid parts of the stored value %j and does not write', async (stored, expected) => {
    const preferences = fakePreferences(stored);
    const set = vi.spyOn(preferences, 'set');
    expect(await createSettingsStore(preferences).load()).toEqual({ ...DEFAULT_SETTINGS, ...expected });
    expect(set).not.toHaveBeenCalled();
  });

  it('ignores invalid fields in a patch', async () => {
    const preferences = fakePreferences('{"locale":"pl"}');
    await createSettingsStore(preferences).save({ sound: 'x', locale: 'de' } as never);
    expect(await createSettingsStore(preferences).load()).toEqual({ locale: 'pl', sound: true, vibration: true });
  });

  it('drops stored fields it does not know when it saves', async () => {
    const preferences = fakePreferences('{"locale":"pl","theme":"dark","sound":false}');
    await createSettingsStore(preferences).save({ vibration: false });
    expect(storedRecord(preferences)).toEqual({ locale: 'pl', sound: false, vibration: false });
  });

  it('replaces a corrupt stored record with the saved change', async () => {
    const preferences = fakePreferences('{broken');
    await createSettingsStore(preferences).save({ sound: false });
    expect(storedRecord(preferences)).toEqual({ sound: false });
  });

  it('keeps both of two quick saves that are not awaited', async () => {
    const preferences = slowPreferences();
    const store = createSettingsStore(preferences);
    const first = store.save({ sound: false });
    const second = store.save({ vibration: false });
    await Promise.all([first, second]);
    expect(await store.load()).toEqual({ sound: false, vibration: false });
  });

  it('ends with the last of several quick changes of one switch, however long each write takes', async () => {
    const preferences = fakePreferences();
    const delays = [15, 1, 1];
    const slow: PreferencesLike = {
      get: (options) => preferences.get(options),
      set: async (options): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, delays.shift() ?? 0));
        return preferences.set(options);
      },
    };
    const store = createSettingsStore(slow);
    void store.save({ sound: false });
    void store.save({ sound: true });
    await store.save({ sound: false });
    expect((await store.load()).sound).toBe(false);
  });

  it('keeps a quick language change and a setting change together', async () => {
    const preferences = slowPreferences();
    const store = createSettingsStore(preferences);
    await Promise.all([store.saveLocale('en'), store.save({ sound: false })]);
    expect(await store.load()).toEqual({ locale: 'en', sound: false, vibration: true });
  });

  it('saves later changes after a write was rejected', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const preferences = fakePreferences();
    const set = vi.spyOn(preferences, 'set').mockRejectedValueOnce(new Error('set'));
    const store = createSettingsStore(preferences);
    await expect(store.save({ sound: false })).resolves.toBeUndefined();
    await store.save({ vibration: false });
    expect(set).toHaveBeenCalledTimes(2);
    expect(await store.load()).toEqual({ sound: true, vibration: false });
    expect(warned.mock.calls).toEqual([['settings save failed']]);
  });

  it('never lets a storage failure reach the game or logs the value', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = createSettingsStore({
      get: () => Promise.reject(new Error('get')),
      set: () => Promise.reject(new Error('set')),
    });
    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    await expect(store.saveLocale('en')).resolves.toBeUndefined();
    await expect(store.save({ sound: false })).resolves.toBeUndefined();
    expect(warned.mock.calls).toEqual([['settings read failed'], ['settings save failed'], ['settings save failed']]);
  });
});
