import type { Locale } from '../content/locale';

export type { Locale };

export const detectLocale = (languages: readonly string[]): Locale =>
  languages[0]?.toLowerCase().startsWith('pl') === true ? 'pl' : 'en';

let current: Locale = 'pl';

export const getLocale = (): Locale => current;

export const setLocale = (locale: Locale): void => {
  current = locale;
};
