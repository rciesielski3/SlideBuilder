import { describe, expect, it } from 'vitest';
import { WORLDS } from '../content/worlds';
import { STRINGS } from './strings';

const rewards = WORLDS.flatMap((world) =>
  world.levels.flatMap((level) => (level.reward ? [{ levelId: level.id, reward: level.reward }] : [])),
);

describe('reward banner names', () => {
  it.each(rewards)('names the reward of $levelId instead of showing its id', ({ reward }) => {
    expect(STRINGS.rewardBanner(reward)).not.toContain(reward.id);
  });

  it('names the four rewards of the park', () => {
    const park = rewards.filter(({ levelId }) => levelId.startsWith('w2-')).map(({ reward }) => reward);
    expect(park.map((reward) => STRINGS.rewardBanner(reward))).toEqual([
      'Nowa nagroda: grzywka',
      'Nowa nagroda: kapelusz odkrywcy',
      'Nowa nagroda: na łyso',
      'Nowa nagroda: kurtka odkrywcy',
    ]);
  });
});
