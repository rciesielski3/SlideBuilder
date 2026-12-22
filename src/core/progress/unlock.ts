import type { WorldDef } from '../levels';
import type { Progress } from './schema';

export const totalStars = (progress: Progress, worlds: readonly WorldDef[]): number =>
  worlds.flatMap((w) => w.levels).reduce((sum, l) => sum + (progress.levels[l.id]?.stars ?? 0), 0);

export const missingStars = (worlds: readonly WorldDef[], worldId: string, progress: Progress): number => {
  const target = worlds.find((w) => w.id === worldId);
  if (!target) return Infinity;
  const earlier = worlds.filter((w) => w.order < target.order);
  return Math.max(0, target.unlock.minStars - totalStars(progress, earlier));
};

export const isWorldUnlocked = (worlds: readonly WorldDef[], worldId: string, progress: Progress): boolean =>
  missingStars(worlds, worldId, progress) === 0;

export const isLevelUnlocked = (
  worlds: readonly WorldDef[],
  worldId: string,
  levelIndex: number,
  progress: Progress,
): boolean => {
  const world = worlds.find((w) => w.id === worldId);
  if (!world || levelIndex < 0 || levelIndex >= world.levels.length) return false;
  if (!isWorldUnlocked(worlds, worldId, progress)) return false;
  if (levelIndex === 0) return true;
  const previous = world.levels[levelIndex - 1];
  return previous !== undefined && (progress.levels[previous.id]?.stars ?? 0) >= 1;
};
