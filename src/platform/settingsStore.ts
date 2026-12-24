import { Preferences } from '@capacitor/preferences';
import { isLocale, type Locale } from '../content/locale';
import { parseJson, warn, type PreferencesLike } from './preferences';

export const SETTINGS_KEY = 'slidebuilder.settings';

export interface SettingsStore {
  /** The language the player picked; undefined means follow the system. */
  loadLocale(): Promise<Locale | undefined>;
  saveLocale(locale: Locale): Promise<void>;
}

export const createSettingsStore = (preferences: PreferencesLike = Preferences): SettingsStore => ({
  async loadLocale(): Promise<Locale | undefined> {
    try {
      const { value } = await preferences.get({ key: SETTINGS_KEY });
      const settings = value === null ? undefined : parseJson(value);
      if (typeof settings !== 'object' || settings === null || !('locale' in settings)) return undefined;
      return isLocale(settings.locale) ? settings.locale : undefined;
    } catch {
      warn('settings read failed');
      return undefined;
    }
  },

  async saveLocale(locale: Locale): Promise<void> {
    try {
      await preferences.set({ key: SETTINGS_KEY, value: JSON.stringify({ locale }) });
    } catch {
      warn('settings save failed');
    }
  },
});
