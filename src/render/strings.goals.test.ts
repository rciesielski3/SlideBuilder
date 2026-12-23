import { afterEach, describe, expect, it } from 'vitest';
import type { Goal } from '../core';
import { setLocale } from './locale';
import { STRINGS } from './strings';

afterEach(() => {
  setLocale('pl');
});

describe('goal wording', () => {
  const cases: readonly [Goal, string, string][] = [
    [{ type: 'finish' }, 'Dojedź do mety', 'Meta'],
    [{ type: 'minHops', value: 1 }, 'Zrób 1 hop', '1 hop'],
    [{ type: 'minHops', value: 2 }, 'Zrób 2 hopy', '2 hopy'],
    [{ type: 'minHops', value: 5 }, 'Zrób 5 hopów', '5 hopów'],
    [{ type: 'minTopSpeed', value: 8 }, 'Rozpędź się do 29 km/h', '29 km/h'],
    [{ type: 'landOnFeet' }, 'Stań na nogach', 'Na nogi'],
    [{ type: 'maxTime', value: 5.3 }, 'Zmieść się w 5,3 s', '5,3 s'],
    [{ type: 'maxTime', value: 6 }, 'Zmieść się w 6 s', '6 s'],
    [{ type: 'minScore', value: 430 }, 'Zdobądź 430 punktów', '430 pkt'],
  ];

  it.each(cases)('words %j', (goal, sentence, short) => {
    expect(STRINGS.goalSentence(goal)).toBe(sentence);
    expect(STRINGS.goalShort(goal)).toBe(short);
  });

  it('declines the noun like Polish does at the teens and after twenty', () => {
    const hops = (value: number): string => STRINGS.goalShort({ type: 'minHops', value });
    expect([hops(12), hops(22), hops(15), hops(24)]).toEqual(['12 hopów', '22 hopy', '15 hopów', '24 hopy']);
    expect(STRINGS.goalSentence({ type: 'minScore', value: 22 })).toBe('Zdobądź 22 punkty');
  });
});

describe('English goal wording', () => {
  const cases: readonly [Goal, string, string][] = [
    [{ type: 'finish' }, 'Reach the finish', 'Finish'],
    [{ type: 'minHops', value: 1 }, 'Hop once', '1 hop'],
    [{ type: 'minHops', value: 2 }, 'Hop 2 times', '2 hops'],
    [{ type: 'minTopSpeed', value: 8 }, 'Hit 29 km/h', '29 km/h'],
    [{ type: 'landOnFeet' }, 'Land on your feet', 'Land it'],
    [{ type: 'maxTime', value: 5.3 }, 'Finish in 5.3 s', '5.3 s'],
    [{ type: 'minScore', value: 430 }, 'Score 430 points', '430 pts'],
    [{ type: 'minScore', value: 1 }, 'Score 1 point', '1 pts'],
  ];

  it.each(cases)('words %j', (goal, sentence, short) => {
    setLocale('en');
    expect(STRINGS.goalSentence(goal)).toBe(sentence);
    expect(STRINGS.goalShort(goal)).toBe(short);
  });
});
