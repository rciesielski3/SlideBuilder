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
});
