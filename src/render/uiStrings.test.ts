import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from './locale';
import { formatNumber, t, templateTexts, UI_STRINGS, type UiKey } from './uiStrings';

afterEach(() => {
  setLocale('pl');
});

const params = (texts: readonly string[]): string[] =>
  [...new Set(texts.flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '')))].sort();

const keys = Object.keys(UI_STRINGS) as UiKey[];

describe('ui string table', () => {
  it.each(keys)('%s has non-empty pl and en', (key) => {
    for (const locale of ['pl', 'en'] as const) {
      const texts = templateTexts(UI_STRINGS[key][locale]);
      expect(texts.length).toBeGreaterThan(0);
      for (const text of texts) expect(text.trim()).not.toBe('');
    }
  });

  it.each(keys)('%s uses the same parameters in en as in pl', (key) => {
    expect(params(templateTexts(UI_STRINGS[key].en))).toEqual(params(templateTexts(UI_STRINGS[key].pl)));
  });
});

describe('plural forms', () => {
  it('uses one, few and many in Polish', () => {
    const hops = (n: number): string => t('goal.minHops.short', { n });
    expect([1, 2, 5, 12, 22, 0, 112].map(hops)).toEqual([
      '1 hop',
      '2 hopy',
      '5 hopów',
      '12 hopów',
      '22 hopy',
      '0 hopów',
      '112 hopów',
    ]);
  });

  it('uses one and other in English', () => {
    setLocale('en');
    const hops = (n: number): string => t('goal.minHops.short', { n });
    expect([1, 2, 5, 12, 22, 0].map(hops)).toEqual(['1 hop', '2 hops', '5 hops', '12 hops', '22 hops', '0 hops']);
  });
});

describe('trash dialog', () => {
  it('agrees the verb and the noun with the number of pieces in Polish', () => {
    expect([1, 3, 4, 5, 12, 22].map((n) => t('clearPieces', { n }))).toEqual([
      'Zniknie 1 klocek.',
      'Znikną 3 klocki.',
      'Znikną 4 klocki.',
      'Zniknie 5 klocków.',
      'Zniknie 12 klocków.',
      'Znikną 22 klocki.',
    ]);
  });

  it('names the pieces in English and asks with the mockup texts in both languages', () => {
    expect([t('clearPrompt'), t('confirm'), t('cancel')]).toEqual(['Usunąć cały tor?', 'Usuń', 'Zostaw']);
    setLocale('en');
    expect([1, 4].map((n) => t('clearPieces', { n }))).toEqual([
      '1 piece will be removed.',
      'All 4 pieces will be removed.',
    ]);
    expect([t('clearPrompt'), t('confirm'), t('cancel')]).toEqual(['Clear the whole track?', 'Clear', 'Keep it']);
  });
});

describe('decimals', () => {
  it('writes a comma in Polish and a point in English', () => {
    expect(t('goal.maxTime', { value: 5.3 })).toBe('Zmieść się w 5,3 s');
    setLocale('en');
    expect(t('goal.maxTime', { value: 5.3 })).toBe('Finish in 5.3 s');
    expect(formatNumber(6)).toBe('6');
  });
});
