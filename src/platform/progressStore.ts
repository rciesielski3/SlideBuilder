import { Preferences } from '@capacitor/preferences';
import { loadProgress, freshProgress, type LoadStatus, type Progress } from '../core/progress';

export const PROGRESS_KEY = 'slidebuilder.progress';
export const PROGRESS_CORRUPT_KEY = 'slidebuilder.progress.corrupt';

export interface PreferencesLike {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
}

export interface ProgressStore {
  loadStoredProgress(): Promise<{ progress: Progress; status: LoadStatus }>;
  save(progress: Progress): Promise<void>;
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const warn = (message: string): void => {
  // eslint-disable-next-line no-console -- failures must not reach the game; payload is never logged
  console.warn(message);
};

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
      const result = loadProgress(text === null ? undefined : parse(text));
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
