import type { WorldDef } from '../levels';
import type { Progress } from './schema';

export const levelStars = (progress: Progress, levelId: string): number => progress.levels[levelId]?.stars ?? 0;

export const totalStars = (progress: Progress, worlds: readonly WorldDef[]): number =>
  worlds.flatMap((w) => w.levels).reduce((sum, l) => sum + levelStars(progress, l.id), 0);

export const MAX_LEVEL_STARS = 3;

export const maxStars = (world: WorldDef): number => world.levels.length * MAX_LEVEL_STARS;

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
  return previous !== undefined && levelStars(progress, previous.id) >= 1;
};

export interface LevelRef {
  readonly worldId: string;
  readonly levelIndex: number;
}

export const nextLevel = (worlds: readonly WorldDef[], ref: LevelRef, progress: Progress): LevelRef | undefined => {
  const next = { worldId: ref.worldId, levelIndex: ref.levelIndex + 1 };
  return isLevelUnlocked(worlds, next.worldId, next.levelIndex, progress) ? next : undefined;
};

export const entryLevel = (worlds: readonly WorldDef[], progress: Progress): LevelRef => {
  for (const world of worlds) {
    const levelIndex = world.levels.findIndex(
      (level, i) => levelStars(progress, level.id) < MAX_LEVEL_STARS && isLevelUnlocked(worlds, world.id, i, progress),
    );
    if (levelIndex !== -1) return { worldId: world.id, levelIndex };
  }
  return { worldId: worlds[0]?.id ?? '', levelIndex: 0 };
};

export const newlyUnlockedWorlds = (worlds: readonly WorldDef[], before: Progress, after: Progress): WorldDef[] =>
  worlds.filter((w) => !isWorldUnlocked(worlds, w.id, before) && isWorldUnlocked(worlds, w.id, after));
