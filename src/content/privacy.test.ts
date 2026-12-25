import { describe, expect, it } from 'vitest';
import { PRIVACY } from './privacy';
import { UI_STRINGS } from '../render/uiStrings';

const text = (locale: 'pl' | 'en'): string =>
  PRIVACY[locale].map(({ heading, body }) => `${heading}\n${body}`).join('\n');

describe('privacy text', () => {
  it('has the same blocks in both languages, none of them empty', () => {
    expect(PRIVACY.pl).toHaveLength(PRIVACY.en.length);
    for (const section of [...PRIVACY.pl, ...PRIVACY.en]) {
      expect(section.heading.trim()).not.toBe('');
      expect(section.body.trim()).not.toBe('');
    }
  });

  it.each(['pl', 'en'] as const)(
    'states the publisher, the backup, the billing library and the policy in %s',
    (locale) => {
      for (const fact of [
        'Adateo Rafał Ciesielski',
        'Google Play Billing',
        'Android',
        'rciesielski.dev/privacy-policy',
        UI_STRINGS.resetProgress[locale],
      ])
        expect(text(locale)).toContain(fact);
    },
  );

  it.each(['pl', 'en'] as const)('lists the links section right after what the game does not have, in %s', (locale) => {
    const headings = PRIVACY[locale].map(({ heading }) => heading);
    const links = headings.findIndex((heading) => heading === (locale === 'pl' ? 'Odnośniki' : 'Links'));
    expect(links).toBeGreaterThan(0);
    expect(headings[links - 1]).toBe(locale === 'pl' ? 'Czego w grze nie ma' : 'What the game does not have');
  });
});
