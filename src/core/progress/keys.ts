import { freshProgress, type Progress } from './schema';

export const PACK_KEYS: Readonly<Record<string, number>> = { keys_1: 1, keys_3: 3 };
export const ALL_KEYS_PACK = 'keys_all';

// itemId and keyable are full reward keys as built by rewardKey ('skin:cap'), not bare ids from skins.json.
export const keysAvailable = (progress: Progress): number => {
  const bought = [...new Set(progress.packs)].reduce(
    (sum, id) => sum + (Object.hasOwn(PACK_KEYS, id) ? (PACK_KEYS[id] ?? 0) : 0),
    0,
  );
  const spent = new Set(progress.keyUnlocked.filter((id) => !progress.rewards.includes(id))).size;
  return Math.max(0, bought - spent);
};

export const isOwned = (progress: Progress, itemId: string, keyable: readonly string[]): boolean =>
  progress.rewards.includes(itemId) ||
  progress.keyUnlocked.includes(itemId) ||
  (progress.packs.includes(ALL_KEYS_PACK) && keyable.includes(itemId));

export const unlockWithKey = (progress: Progress, itemId: string, keyable: readonly string[]): Progress | undefined => {
  if (!keyable.includes(itemId) || isOwned(progress, itemId, keyable) || keysAvailable(progress) < 1) return undefined;
  return { ...progress, keyUnlocked: [...progress.keyUnlocked, itemId] };
};

export const resetProgress = (progress: Progress): Progress => ({
  ...freshProgress(),
  keyUnlocked: progress.keyUnlocked,
  packs: progress.packs,
});
