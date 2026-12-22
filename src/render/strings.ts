import type { Goal, Outcome, Reward } from '../core';
import { toKmh } from './utils/speed';

const OUTCOMES: Readonly<Record<Outcome, string>> = {
  finished: 'Meta!',
  'flew-off': 'Wywrotka!',
  stalled: 'Utknął',
  timeout: 'Koniec czasu',
};

// placeholder until the content carries PL/EN names
const REWARD_NAMES: Readonly<Record<string, string>> = {
  cap: 'czapka',
  hoodie: 'bluza',
  ponytail: 'kucyk',
  crown: 'korona',
  emo: 'grzywka',
  'explorer-hat': 'kapelusz odkrywcy',
  bald: 'na łyso',
  'explorer-jacket': 'kurtka odkrywcy',
};

const plural = (n: number, one: string, few: string, many: string): string => {
  const lastTwo = n % 100;
  const last = n % 10;
  if (n === 1) return one;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
};

const decimal = (n: number): string => String(n).replace('.', ',');

const goalSentence = (goal: Goal): string => {
  switch (goal.type) {
    case 'finish':
      return 'Dojedź do mety';
    case 'minHops':
      return `Zrób ${String(goal.value)} ${plural(goal.value, 'hop', 'hopy', 'hopów')}`;
    case 'minTopSpeed':
      return `Rozpędź się do ${String(toKmh(goal.value))} km/h`;
    case 'landOnFeet':
      return 'Stań na nogach';
    case 'maxTime':
      return `Zmieść się w ${decimal(goal.value)} s`;
    case 'minScore':
      return `Zdobądź ${String(goal.value)} ${plural(goal.value, 'punkt', 'punkty', 'punktów')}`;
  }
};

const goalShort = (goal: Goal): string => {
  switch (goal.type) {
    case 'finish':
      return 'Meta';
    case 'minHops':
      return `${String(goal.value)} ${plural(goal.value, 'hop', 'hopy', 'hopów')}`;
    case 'minTopSpeed':
      return `${String(toKmh(goal.value))} km/h`;
    case 'landOnFeet':
      return 'Na nogi';
    case 'maxTime':
      return `${decimal(goal.value)} s`;
    case 'minScore':
      return `${String(goal.value)} pkt`;
  }
};

export const STRINGS = {
  title: 'Slide Builder',
  play: 'Graj',
  worlds: 'Światy',
  soon: 'Wkrótce',
  settings: 'Ustawienia',
  ok: 'OK',
  starCount: (stars: number, max: number): string => `${String(stars)}/${String(max)}`,
  exitHint: 'Naciśnij wstecz jeszcze raz, aby wyjść',
  build: 'Popraw tor',
  levels: 'Poziomy',
  next: 'Dalej',
  clearPrompt: 'Wyczyścić cały tor?',
  confirm: 'Wyczyść',
  cancel: 'Anuluj',
  speedUnit: 'km/h',
  hopCue: (bonus: number): string => `Hop! +${String(bonus)}`,
  dismountCue: (bonus: number): string => `Na nogi! +${String(bonus)}`,
  pieceCount: (count: number, max: number): string => `${String(count)}/${String(max)}`,
  goalSentence,
  goalShort,
  rewardBanner: ({ id }: Reward): string => `Nowa nagroda: ${REWARD_NAMES[id] ?? id}`,
  unlockBanner: (names: readonly string[]): string => {
    const [first = '', ...rest] = names;
    return `Odblokowano świat: ${first}${rest.length > 0 ? ` +${String(rest.length)}` : ''}`;
  },
  outcome: OUTCOMES,
} as const;
