import { Preferences } from '@capacitor/preferences';
import { isLocale, type Locale } from '../content/locale';
import { parseJson, warn, type PreferencesLike } from './preferences';

export const SETTINGS_KEY = 'slidebuilder.settings';

export interface Settings {
  /** The language the player picked; undefined means follow the system. */
  locale?: Locale;
  sound: boolean;
  vibration: boolean;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, vibration: true };

export interface SettingsStore {
  load(): Promise<Settings>;
  save(patch: Partial<Settings>): Promise<void>;
  loadLocale(): Promise<Locale | undefined>;
  saveLocale(locale: Locale): Promise<void>;
}

const validFields = (value: unknown): Partial<Settings> => {
  if (typeof value !== 'object' || value === null) return {};
  const fields: Partial<Settings> = {};
  if ('locale' in value && isLocale(value.locale)) fields.locale = value.locale;
  if ('sound' in value && typeof value.sound === 'boolean') fields.sound = value.sound;
  if ('vibration' in value && typeof value.vibration === 'boolean') fields.vibration = value.vibration;
  return fields;
};

export const createSettingsStore = (preferences: PreferencesLike = Preferences): SettingsStore => {
  const read = async (): Promise<Partial<Settings>> => {
    const { value } = await preferences.get({ key: SETTINGS_KEY });
    return validFields(value === null ? undefined : parseJson(value));
  };

  // Each save reads the record and writes it back whole, so overlapping saves would drop each other's field.
  let queue: Promise<void> = Promise.resolve();

  const load = async (): Promise<Settings> => {
    try {
      return { ...DEFAULT_SETTINGS, ...(await read()) };
    } catch {
      warn('settings read failed');
      return { ...DEFAULT_SETTINGS };
    }
  };

  const save = (patch: Partial<Settings>): Promise<void> => {
    const write = async (): Promise<void> => {
      try {
        const record = { ...(await read()), ...validFields(patch) };
        await preferences.set({ key: SETTINGS_KEY, value: JSON.stringify(record) });
      } catch {
        warn('settings save failed');
      }
    };
    queue = queue.then(write);
    return queue;
  };

  return {
    load,
    save,
    loadLocale: async () => (await load()).locale,
    saveLocale: (locale) => save({ locale }),
  };
};
