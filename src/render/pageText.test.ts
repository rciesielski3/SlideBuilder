import { afterEach, describe, expect, it } from 'vitest';
import { CREDITS } from '../content/credits';
import { setLocale } from './locale';
import { pageText } from './pageText';

afterEach(() => {
  setLocale('pl');
});

describe('page text', () => {
  it('gives the privacy text in the current language', () => {
    expect(pageText('privacy')[0]?.heading).toBe('Wydawca');
    setLocale('en');
    expect(pageText('privacy')[0]?.heading).toBe('Publisher');
  });

  it('gives every credit with its author, licence, source address and full text', () => {
    const sections = pageText('licences');
    expect(sections.map((s) => s.heading)).toEqual(CREDITS.map((c) => c.name));
    const plugin = sections.find((s) => s.heading === '@capgo/native-purchases')?.body;
    expect(plugin).toContain('MPL-2.0');
    expect(plugin).toContain('Kod źródłowy: https://github.com/Cap-go/capacitor-native-purchases');
    expect(plugin).toContain('Mozilla Public License Version 2.0');
  });
});
