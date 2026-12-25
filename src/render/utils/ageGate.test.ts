import { describe, expect, it } from 'vitest';
import { isAdultYear } from './ageGate';

describe('the age gate', () => {
  it.each([
    ['2008', 2026, true],
    ['2009', 2026, false],
    ['2007', 2026, true],
    ['2008', 2025, false],
    ['2008', 2027, true],
    ['1900', 2026, true],
    ['1899', 2026, false],
    ['0000', 2026, false],
    ['2026', 2026, false],
    ['2030', 2026, false],
  ])('judges the year %s in %i as adult: %s', (digits, now, adult) => {
    expect(isAdultYear(digits, now)).toBe(adult);
  });

  it.each(['', '1', '198', '19870', '19a7', ' 987', '-198'])(
    'turns down the unfinished or odd entry "%s"',
    (digits) => {
      expect(isAdultYear(digits, 2026)).toBe(false);
    },
  );

  it('turns everyone down when the clock gives no year', () => {
    expect(isAdultYear('1980', Number.NaN)).toBe(false);
  });
});
