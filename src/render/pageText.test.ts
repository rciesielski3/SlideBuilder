import { afterEach, describe, expect, it } from 'vitest';
import { APACHE, CREDITS } from '../content/credits';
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
    expect(sections.map((s) => s.heading)).toEqual([...CREDITS.map((c) => c.name), APACHE]);
    const plugin = sections.find((s) => s.heading === '@capgo/native-purchases')?.body;
    expect(plugin).toContain('MPL-2.0');
    expect(plugin).toContain('Kod źródłowy: https://github.com/Cap-go/capacitor-native-purchases');
    expect(plugin).toContain('Mozilla Public License Version 2.0');
  });

  it('gives the Apache licence text once, after the credits', () => {
    const withText = pageText('licences').filter((s) => s.body.includes('END OF TERMS AND CONDITIONS'));
    expect(withText.map((s) => s.heading)).toEqual([APACHE]);
  });

  it('lists the components of a family and gives a licence address without calling it source code', () => {
    const google = pageText('licences').find((s) => s.heading === 'Google Play Billing, Google Play services')?.body;
    expect(google?.split('\n').slice(1, 3)).toEqual([
      'Android Software Development Kit License',
      'https://developer.android.com/studio/terms.html',
    ]);
    expect(google).toContain('com.android.billingclient:billing, play-services-base');
    expect(google).not.toContain('Kod źródłowy');
  });
});
