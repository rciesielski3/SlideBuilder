import { freshProgress, type Progress } from './schema';

export const PACK_KEYS: Readonly<Record<string, number>> = { keys_1: 1, keys_3: 3 };
export const ALL_KEYS_PACK = 'keys_all';
export const PACK_IDS: readonly string[] = [...Object.keys(PACK_KEYS), ALL_KEYS_PACK];

// itemId and keyable are full reward keys as built by rewardKey ('skin:cap'), not bare ids from skins.json.
export const keysBought = (progress: Progress): number =>
  [...new Set(progress.packs)].reduce((sum, id) => sum + (Object.hasOwn(PACK_KEYS, id) ? (PACK_KEYS[id] ?? 0) : 0), 0);

export const keysSpent = (progress: Progress): number =>
  new Set(progress.keyUnlocked.filter((id) => !progress.rewards.includes(id))).size;

export const keysAvailable = (progress: Progress): number => Math.max(0, keysBought(progress) - keysSpent(progress));

export const isOwned = (
  progress: Progress,
  itemId: string,
  keyable: readonly string[],
  free: readonly string[] = [],
): boolean =>
  free.includes(itemId) ||
  progress.rewards.includes(itemId) ||
  progress.keyUnlocked.includes(itemId) ||
  (progress.packs.includes(ALL_KEYS_PACK) && keyable.includes(itemId));

export const unlockWithKey = (progress: Progress, itemId: string, keyable: readonly string[]): Progress | undefined => {
  if (!keyable.includes(itemId) || isOwned(progress, itemId, keyable) || keysAvailable(progress) < 1) return undefined;
  return { ...progress, keyUnlocked: [...progress.keyUnlocked, itemId] };
};

export const addPack = (progress: Progress, packId: string): Progress =>
  progress.packs.includes(packId) ? progress : { ...progress, packs: [...progress.packs, packId] };

export const samePacks = (a: Progress, b: Progress): boolean =>
  a.packs.length === b.packs.length && a.packs.every((id, i) => id === b.packs[i]);

export const replaceKnownPacks = (progress: Progress, owned: readonly string[]): Progress => ({
  ...progress,
  packs: [
    ...progress.packs.filter((id) => !PACK_IDS.includes(id)),
    ...new Set(owned.filter((id) => PACK_IDS.includes(id))),
  ],
});

export const hasProgressToReset = ({ levels, rewards }: Progress): boolean =>
  Object.keys(levels).length > 0 || rewards.length > 0;

export const resetProgress = (progress: Progress): Progress => ({
  ...freshProgress(),
  keyUnlocked: progress.keyUnlocked.filter((id) => !progress.rewards.includes(id)),
  packs: progress.packs,
});
