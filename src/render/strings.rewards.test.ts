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

  it('words the new world window in Polish and in English', () => {
    expect([STRINGS.worldTitle, STRINGS.later, STRINGS.go]).toEqual(['Nowy świat!', 'Później', 'Jedziemy!']);
    setLocale('en');
    expect([STRINGS.worldTitle, STRINGS.later, STRINGS.go]).toEqual(['New world!', 'Later', "Let's go!"]);
  });

  it('names the rewards of the park and of winter', () => {
    const of = (prefix: string): string[] =>
      rewards.filter(({ levelId }) => levelId.startsWith(prefix)).map(({ reward }) => STRINGS.rewardName(reward));
    expect(of('w2-')).toEqual(['Kucyk', 'Kapelusz odkrywcy', 'Kurtka odkrywcy']);
    expect(of('w3-')).toEqual(['Czapka z pomponem', 'Grzywka', 'Na łyso', 'Kurtka narciarska']);
  });

  it('names the rewards in English and the unlocked world by id', () => {
    setLocale('en');
    const of = (prefix: string): string[] =>
      rewards.filter(({ levelId }) => levelId.startsWith(prefix)).map(({ reward }) => STRINGS.rewardName(reward));
    expect(of('w2-')).toEqual(['Ponytail', 'Explorer Hat', 'Explorer Jacket']);
    expect(of('w3-')).toEqual(['Pom-Pom Hat', 'Side Bangs', 'Bald', 'Ski Jacket']);
    const [playground] = WORLDS;
    expect(STRINGS.worldName(playground ?? { id: '', name: '' })).toBe('Playground');
  });
});
