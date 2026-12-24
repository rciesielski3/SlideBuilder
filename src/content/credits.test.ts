import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { CREDITS } from './credits';

const credit = (name: string): (typeof CREDITS)[number] | undefined => CREDITS.find((c) => c.name === name);

describe('credits', () => {
  it('lists Nunito under the SIL Open Font License with the full licence text', () => {
    expect(credit('Nunito')).toMatchObject({ kind: 'font', licence: 'SIL Open Font License 1.1' });
    expect(credit('Nunito')?.licenceText).toContain('SIL OPEN FONT LICENSE');
  });

  it.each([...Object.keys(pkg.dependencies), '@capacitor/android'])('credits %s with its licence text', (name) => {
    expect(credit(name)?.licenceText).toMatch(/Permission is hereby granted|Mozilla Public License/);
  });

  it('names the MPL-2.0 of the purchases plugin and where its source is', () => {
    expect(credit('@capgo/native-purchases')).toMatchObject({
      licence: 'MPL-2.0',
      source: 'https://github.com/Cap-go/capacitor-native-purchases',
    });
    expect(credit('@capgo/native-purchases')?.licenceText).toContain('Mozilla Public License Version 2.0');
  });
});
