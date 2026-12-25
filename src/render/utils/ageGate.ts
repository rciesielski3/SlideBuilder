export const GATE_AGE = 18;
export const YEAR_DIGITS = 4;
const OLDEST_YEAR = 1900;

/** Whether `digits` is a birth year of someone old enough for the grown-ups' area; compares calendar years, with no month or day. */
export const isAdultYear = (digits: string, currentYear: number): boolean => {
  if (!/^\d{4}$/.test(digits)) return false;
  const born = Number(digits);
  return born >= OLDEST_YEAR && currentYear - born >= GATE_AGE;
};
