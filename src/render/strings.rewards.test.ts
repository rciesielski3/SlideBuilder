import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../content/worlds';
import { setLocale } from './locale';
import { STRINGS } from './strings';

const rewards = WORLDS.flatMap((world) =>
  world.levels.flatMap((level) => (level.reward ? [{ levelId: level.id, reward: level.reward }] : [])),
);

afterEach(() => {
  setLocale('pl');
});

describe('reward names', () => {
  it.each(rewards)('names the reward of $levelId instead of showing its id', ({ reward }) => {
    expect(STRINGS.rewardName(reward)).not.toContain(reward.id);
  });

  it('names the four rewards of the park', () => {
    const park = rewards.filter(({ levelId }) => levelId.startsWith('w2-')).map(({ reward }) => reward);
    expect(park.map((reward) => STRINGS.rewardName(reward))).toEqual([
      'Grzywka',
      'Kapelusz odkrywcy',
      'Na łyso',
      'Kurtka odkrywcy',
    ]);
  });

  it('names the park rewards in English and the unlocked world by id', () => {
    setLocale('en');
    const park = rewards.filter(({ levelId }) => levelId.startsWith('w2-')).map(({ reward }) => reward);
    expect(park.map((reward) => STRINGS.rewardName(reward))).toEqual([
      'Side Bangs',
      'Explorer Hat',
      'Bald',
      'Explorer Jacket',
    ]);
    const [playground] = WORLDS;
    expect(STRINGS.worldName(playground ?? { id: '', name: '' })).toBe('Playground');
    expect(STRINGS.unlockBanner([STRINGS.worldName({ id: 'w1', name: 'Plac zabaw' })])).toBe(
      'World unlocked: Playground',
    );
  });
});
