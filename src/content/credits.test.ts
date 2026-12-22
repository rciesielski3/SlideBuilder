import { describe, expect, it } from 'vitest';
import { CREDITS } from './credits';

describe('credits', () => {
  it('lists Nunito under the SIL Open Font License with the full licence text', () => {
    const nunito = CREDITS.find((credit) => credit.name === 'Nunito');
    expect(nunito).toMatchObject({ kind: 'font', licence: 'SIL Open Font License 1.1' });
    expect(nunito?.licenceText).toContain('SIL OPEN FONT LICENSE');
  });
});
