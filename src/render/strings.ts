import type { Goal, Outcome, Reward } from '../core';
import { REWARD_NAMES, WORLD_NAMES, type LocalizedName } from '../content/names';
import { getLocale } from './locale';
import { toKmh } from '../core/utils/speed';
import { t } from './uiStrings';

const named = (names: Readonly<Record<string, LocalizedName>>, id: string, fallback: string): string =>
  names[id]?.[getLocale()] ?? fallback;

const goalSentence = (goal: Goal): string => {
  switch (goal.type) {
    case 'finish':
      return t('goal.finish');
    case 'minHops':
      return t('goal.minHops', { n: goal.value });
    case 'minTopSpeed':
      return t('goal.minTopSpeed', { value: toKmh(goal.value) });
    case 'landOnFeet':
      return t('goal.landOnFeet');
    case 'maxTime':
      return t('goal.maxTime', { value: goal.value });
    case 'minScore':
      return t('goal.minScore', { n: goal.value });
  }
};

// B4-goals: the pill shows the goal icon and only the number; finish and landing need no number
const goalChip = (goal: Goal): string => {
  switch (goal.type) {
    case 'finish':
    case 'landOnFeet':
      return '';
    case 'minHops':
      return t('goal.minHops.chip', { n: goal.value });
    case 'minTopSpeed':
      return t('goal.minTopSpeed.chip', { value: toKmh(goal.value) });
    case 'maxTime':
      return t('goal.maxTime.chip', { value: goal.value });
    case 'minScore':
      return t('goal.minScore.chip', { n: goal.value });
  }
};

// getters keep call sites reading the current locale on every access
export const STRINGS = {
  get titleTop(): string {
    return t('title.top');
  },
  get titleBottom(): string {
    return t('title.bottom');
  },
  get play(): string {
    return t('play');
  },
  get worlds(): string {
    return t('worlds');
  },
  get soon(): string {
    return t('soon');
  },
  get newWorld(): string {
    return t('newWorld');
  },
  get exitHint(): string {
    return t('exitHint');
  },
  get build(): string {
    return t('build');
  },
  get levels(): string {
    return t('levels');
  },
  get next(): string {
    return t('next');
  },
  get clearPrompt(): string {
    return t('clearPrompt');
  },
  get confirm(): string {
    return t('confirm');
  },
  get cancel(): string {
    return t('cancel');
  },
  get speedUnit(): string {
    return t('speedUnit');
  },
  get fellCue(): string {
    return t('fellCue');
  },
  get finishCue(): string {
    return t('finishCue');
  },
  get impactCue(): string {
    return t('impactCue');
  },
  get replay(): string {
    return t('replay');
  },
  starCount: (stars: number, max: number): string => `${String(stars)}/${String(max)}`,
  hopCue: (bonus: number): string => t('hopCue', { bonus }),
  dismountCue: (bonus: number): string => t('dismountCue', { bonus }),
  clearPieces: (n: number): string => t('clearPieces', { n }),
  pieceCount: (count: number, max: number): string => `${String(count)}/${String(max)}`,
  goalSentence,
  goalChip,
  pointsMissing: (n: number): string => t('pointsMissing', { n }),
  scoreTarget: (n: number): string => t('scoreTarget', { n }),
  worldName: ({ id, name }: { readonly id: string; readonly name: string }): string => named(WORLD_NAMES, id, name),
  rewardName: ({ id }: Reward): string => named(REWARD_NAMES, id, id),
  get rewardTitle(): string {
    return t('reward.title');
  },
  get later(): string {
    return t('reward.later');
  },
  get wear(): string {
    return t('reward.wear');
  },
  unlockBanner: (names: readonly string[]): string => {
    const [first = '', ...rest] = names;
    return `${t('banner.unlock', { name: first })}${rest.length > 0 ? ` +${String(rest.length)}` : ''}`;
  },
  outcome: (outcome: Outcome): string => t(`outcome.${outcome}`),
} as const;
