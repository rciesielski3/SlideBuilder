import { afterEach, describe, expect, it } from 'vitest';
import { detectLocale, getLocale, setLocale } from './locale';
import { STRINGS } from './strings';
import { t } from './uiStrings';

afterEach(() => {
  setLocale('pl');
});

describe('detectLocale', () => {
  it.each([
    [['pl-PL', 'en-US'], 'pl'],
    [['PL'], 'pl'],
    [['en-US', 'pl'], 'en'],
    [['de-DE'], 'en'],
    [[], 'en'],
  ] as const)('maps %j to %s', (languages, expected) => {
    expect(detectLocale(languages)).toBe(expected);
  });
});

describe('runtime locale', () => {
  it('defaults to Polish', () => {
    expect(getLocale()).toBe('pl');
  });

  it('changes every subsequent text when switched mid-run', () => {
    expect([STRINGS.play, t('play'), STRINGS.outcome('timeout')]).toEqual(['Graj', 'Graj', 'Koniec czasu']);
    setLocale('en');
    expect([STRINGS.play, t('play'), STRINGS.outcome('timeout')]).toEqual(['Play', 'Play', "Time's up"]);
    setLocale('pl');
    expect(STRINGS.play).toBe('Graj');
  });
});
