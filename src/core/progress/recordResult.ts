import type { LevelDef, Reward } from '../levels';
import type { LevelProgress, Progress, StarCount } from './schema';

export const rewardKey = (reward: Reward): string => `${reward.kind}:${reward.id}`;

const earned = (reward: Reward, stars: StarCount): boolean => (reward.when === 'threeStars' ? stars === 3 : stars >= 1);

export const recordResult = (
  progress: Progress,
  level: LevelDef,
  stars: StarCount,
  score: number,
): { progress: Progress; newRewards: Reward[] } => {
  const prev: LevelProgress = progress.levels[level.id] ?? { stars: 0, bestScore: 0, attempts: 0 };
  const best = Math.max(prev.stars, stars) as StarCount;
  const entry: LevelProgress = {
    stars: best,
    bestScore: Math.max(prev.bestScore, score),
    attempts: prev.attempts + 1,
  };
  const { reward } = level;
  const grant = reward !== undefined && earned(reward, best) && !progress.rewards.includes(rewardKey(reward));
  return {
    progress: {
      ...progress,
      levels: { ...progress.levels, [level.id]: entry },
      rewards: grant ? [...progress.rewards, rewardKey(reward)] : progress.rewards,
    },
    newRewards: grant ? [reward] : [],
  };
};
