import { Preferences } from '@capacitor/preferences';
import { loadProgress, freshProgress, type LoadStatus, type Progress } from '../core/progress';
import { parseJson, warn, type PreferencesLike } from './preferences';

export const PROGRESS_KEY = 'slidebuilder.progress';
export const PROGRESS_CORRUPT_KEY = 'slidebuilder.progress.corrupt';

export interface ProgressStore {
  loadStoredProgress(): Promise<{ progress: Progress; status: LoadStatus }>;
  save(progress: Progress): Promise<void>;
}

export const createProgressStore = (preferences: PreferencesLike = Preferences): ProgressStore => {
  // Set when the stored copy must not be overwritten (newer app version, or the read itself failed).
  let writeBlocked = false;

  const readText = async (): Promise<string | null> => {
    try {
      return (await preferences.get({ key: PROGRESS_KEY })).value;
    } catch {
      writeBlocked = true;
      warn('progress read failed');
      return null;
    }
  };

  return {
    async loadStoredProgress(): Promise<{ progress: Progress; status: LoadStatus }> {
      const text = await readText();
      const result = loadProgress(text === null ? undefined : parseJson(text));
      if (result.status === 'corrupt' && text !== null) {
        try {
          await preferences.set({ key: PROGRESS_CORRUPT_KEY, value: text });
        } catch {
          writeBlocked = true;
          warn('progress backup failed');
          return { progress: freshProgress(), status: 'corrupt' };
        }
      }
      if (result.status === 'future') writeBlocked = true;
      return result;
    },

    async save(progress: Progress): Promise<void> {
      if (writeBlocked) return;
      try {
        await preferences.set({ key: PROGRESS_KEY, value: JSON.stringify(progress) });
      } catch {
        warn('progress save failed');
      }
    },
  };
};
