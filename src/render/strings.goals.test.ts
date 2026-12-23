import { afterEach, describe, expect, it } from 'vitest';
import type { Goal } from '../core';
import { setLocale } from './locale';
import { STRINGS } from './strings';

afterEach(() => {
  setLocale('pl');
});

describe('goal wording', () => {
  const cases: readonly [Goal, string, string][] = [
    [{ type: 'finish' }, 'Dojedź do mety', ''],
    [{ type: 'minHops', value: 1 }, 'Zrób 1 hop', '×1'],
    [{ type: 'minHops', value: 2 }, 'Zrób 2 hopy', '×2'],
    [{ type: 'minHops', value: 5 }, 'Zrób 5 hopów', '×5'],
    [{ type: 'minTopSpeed', value: 8 }, 'Rozpędź się do 29 km/h', '29'],
    [{ type: 'landOnFeet' }, 'Stań na nogach', ''],
    [{ type: 'maxTime', value: 5.3 }, 'Zmieść się w 5,3 s', '5,3'],
    [{ type: 'maxTime', value: 6 }, 'Zmieść się w 6 s', '6'],
    [{ type: 'minScore', value: 430 }, 'Zdobądź 430 punktów', '430'],
  ];

  it.each(cases)('words %j and puts only its number on the pill', (goal, sentence, chip) => {
    expect(STRINGS.goalSentence(goal)).toBe(sentence);
    expect(STRINGS.goalChip(goal)).toBe(chip);
  });

  it('declines the noun like Polish does at the teens and after twenty', () => {
    const hops = (value: number): string => STRINGS.goalSentence({ type: 'minHops', value });
    expect([hops(12), hops(22), hops(15), hops(24)]).toEqual([
      'Zrób 12 hopów',
      'Zrób 22 hopy',
      'Zrób 15 hopów',
      'Zrób 24 hopy',
    ]);
    expect(STRINGS.goalSentence({ type: 'minScore', value: 22 })).toBe('Zdobądź 22 punkty');
  });

  it('says how many points are missing, in the genitive after one', () => {
    expect([1, 2, 5, 12, 18, 22].map(STRINGS.pointsMissing)).toEqual([
      'Brakuje 1 punktu',
      'Brakuje 2 punktów',
      'Brakuje 5 punktów',
      'Brakuje 12 punktów',
      'Brakuje 18 punktów',
      'Brakuje 22 punktów',
    ]);
  });

  it('names the score to reach without the noun above a progress bar', () => {
    expect(STRINGS.scoreTarget(430)).toBe('Zdobądź 430');
  });
});

describe('English goal wording', () => {
  const cases: readonly [Goal, string, string][] = [
    [{ type: 'finish' }, 'Reach the finish', ''],
    [{ type: 'minHops', value: 1 }, 'Hop once', '×1'],
    [{ type: 'minHops', value: 2 }, 'Hop 2 times', '×2'],
    [{ type: 'minTopSpeed', value: 8 }, 'Hit 29 km/h', '29'],
    [{ type: 'landOnFeet' }, 'Land on your feet', ''],
    [{ type: 'maxTime', value: 5.3 }, 'Finish in 5.3 s', '5.3'],
    [{ type: 'minScore', value: 430 }, 'Score 430 points', '430'],
    [{ type: 'minScore', value: 1 }, 'Score 1 point', '1'],
  ];

  it.each(cases)('words %j and puts only its number on the pill', (goal, sentence, chip) => {
    setLocale('en');
    expect(STRINGS.goalSentence(goal)).toBe(sentence);
    expect(STRINGS.goalChip(goal)).toBe(chip);
  });

  it('says how many points are missing', () => {
    setLocale('en');
    expect([1, 2, 5, 18].map(STRINGS.pointsMissing)).toEqual([
      '1 point to go',
      '2 points to go',
      '5 points to go',
      '18 points to go',
    ]);
    expect(STRINGS.scoreTarget(430)).toBe('Score 430');
  });
});
