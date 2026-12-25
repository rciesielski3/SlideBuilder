import { describe, expect, it } from 'vitest';
import { PRIVACY } from './privacy';
import { PACK_IDS } from '../core';
import { UI_STRINGS } from '../render/uiStrings';

const text = (locale: 'pl' | 'en'): string =>
  PRIVACY[locale].map(({ heading, body }) => `${heading}\n${body}`).join('\n');

const section = (locale: 'pl' | 'en', heading: string): string =>
  PRIVACY[locale].find((s) => s.heading === heading)?.body ?? '';

const PURCHASES = { pl: 'Zakupy', en: 'Purchases' } as const;
const DELETING = { pl: 'Usuwanie danych', en: 'Deleting data' } as const;
const BACKUP = { pl: 'Dane na urządzeniu', en: 'Data on your device' } as const;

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

describe('privacy text about purchases', () => {
  // a pack that is not a key pack would make the paragraph untrue
  it('describes key packs only while every pack is one', () => {
    expect(PACK_IDS.every((id) => id.startsWith('keys_'))).toBe(true);
  });

  it.each(['pl', 'en'] as const)('no longer says there is nothing to buy, in %s', (locale) => {
    expect(text(locale)).not.toMatch(/nic do kupienia|nothing to buy/i);
  });

  it.each([
    ['pl', /klucz/i, /roku urodzenia/i, /nie jest zapisywany ani wysyłany/i, /pyta Google Play/i],
    ['en', /key/i, /year of birth/i, /not stored or sent/i, /asks Google Play/i],
  ] as const)(
    'names Google Play, the gate, the key packs and what is stored on the device in %s',
    (locale, keys, gate, yearKept, asks) => {
      const body = section(locale, PURCHASES[locale]);
      expect(body).toContain('Google Play Billing');
      expect(body).toContain(UI_STRINGS.adults[locale]);
      expect(body).toContain(UI_STRINGS.look[locale]);
      for (const pattern of [keys, gate, yearKept, asks]) expect(body).toMatch(pattern);
    },
  );

  it.each([
    ['pl', /może wysyłać do Google dane diagnostyczne/, /My ich nie otrzymujemy/, /własnej analityki/],
    ['en', /may send Google diagnostic data/, /We do not receive it/, /analytics of our own/],
  ] as const)(
    'says the billing library may send diagnostics to Google, not to us, in %s',
    (locale, sends, notUs, own) => {
      const body = section(locale, PURCHASES[locale]);
      expect(body).toMatch(sends);
      expect(body).toMatch(notUs);
      expect(body).not.toMatch(/zasad Google|under Google/i);
      expect(section(locale, locale === 'pl' ? 'Czego w grze nie ma' : 'What the game does not have')).toMatch(own);
    },
  );

  it.each([
    ['pl', /rzeczy odblokowane kluczem/, /kopia zapasowa systemu/],
    ['en', /things unlocked with a key/, /system backup/],
  ] as const)('agrees with the backup paragraph about what is saved in %s', (locale, unlocked, backup) => {
    const body = section(locale, PURCHASES[locale]);
    expect(body).toMatch(unlocked);
    expect(body).toMatch(backup);
    expect(section(locale, BACKUP[locale])).toMatch(backup);
    expect(body).not.toMatch(/tylko nazwy|only the names/i);
  });

  it.each([
    ['pl', /rzeczy odblokowane kluczem zostają/, /znika, a jej klucz wraca/],
    ['en', /things unlocked with a key stay/, /disappears and its key comes back/],
  ] as const)('tells what a reset keeps and what it takes back in %s', (locale, keeps, takes) => {
    const body = section(locale, DELETING[locale]);
    expect(body).toMatch(keeps);
    expect(body).toMatch(takes);
    expect(body).toContain(locale === 'pl' ? 'zakupy' : 'purchases');
  });
});
