import type { WorldDef } from '../levels';
import { isOwned, unlockWithKey } from './keys';
import type { Progress } from './schema';

export const LOOK_SLOTS = ['head', 'top', 'hair'] as const;
export type LookSlot = (typeof LOOK_SLOTS)[number];

export interface SkinInfo {
  readonly id: string;
  readonly slot: LookSlot;
  readonly free?: boolean;
  readonly key?: boolean;
}

export interface LookCatalogue {
  readonly skins: readonly SkinInfo[];
  readonly hairColours: readonly string[];
}

export interface Look {
  readonly head: string;
  readonly top: string;
  readonly hair: string;
  readonly hairColor: string;
}

export const DEFAULT_LOOK: Look = { head: 'helmet', top: 'tshirt', hair: 'short', hairColor: 'brown' };

export const skinKey = (id: string): string => `skin:${id}`;

const grantedSkins = (worlds: readonly WorldDef[]): ReadonlySet<string> =>
  new Set(
    worlds.flatMap((w) => w.levels.flatMap(({ reward }) => (reward?.kind === 'skin' ? [skinKey(reward.id)] : []))),
  );

export interface SkinSource {
  readonly worldId: string;
  readonly levelIndex: number;
  /** The trophy needs all three stars. */
  readonly threeStars: boolean;
}

/** The level that gives a thing, if any. */
export const skinSource = (worlds: readonly WorldDef[], id: string): SkinSource | undefined => {
  for (const world of worlds) {
    const levelIndex = world.levels.findIndex(({ reward }) => reward?.kind === 'skin' && reward.id === id);
    const reward = world.levels[levelIndex]?.reward;
    if (reward) return { worldId: world.id, levelIndex, threeStars: reward.when === 'threeStars' };
  }
  return undefined;
};

/** Free things and things a level of a loaded world gives; the rest (a world that is not in the game yet) stays hidden. */
export const visibleSkins = (catalogue: LookCatalogue, worlds: readonly WorldDef[]): readonly SkinInfo[] => {
  const granted = grantedSkins(worlds);
  return catalogue.skins.filter((s) => s.free === true || granted.has(skinKey(s.id)));
};

const keyableSkins = (catalogue: LookCatalogue): string[] =>
  catalogue.skins.filter((s) => s.key === true).map((s) => skinKey(s.id));

export const ownsSkin = (progress: Progress, catalogue: LookCatalogue, id: string): boolean =>
  isOwned(
    progress,
    skinKey(id),
    keyableSkins(catalogue),
    catalogue.skins.filter((s) => s.free === true).map((s) => skinKey(s.id)),
  );

/** Spends a key on a visible thing that keys open; undefined when it cannot be done. */
export const unlockSkin = (
  progress: Progress,
  catalogue: LookCatalogue,
  worlds: readonly WorldDef[],
  id: string,
): Progress | undefined =>
  visibleSkins(catalogue, worlds).some((s) => s.id === id)
    ? unlockWithKey(progress, skinKey(id), keyableSkins(catalogue))
    : undefined;

/** What the rider wears: a saved choice that is hidden, lost or unknown shows as the default, and the save stays as it is. */
export const resolveLook = (progress: Progress, catalogue: LookCatalogue, worlds: readonly WorldDef[]): Look => {
  const visible = visibleSkins(catalogue, worlds);
  const pick = (slot: LookSlot): string => {
    const saved = progress.look[slot];
    const skin = visible.find((s) => s.slot === slot && s.id === saved);
    return skin && ownsSkin(progress, catalogue, skin.id) ? skin.id : DEFAULT_LOOK[slot];
  };
  const colour = progress.look.hairColor;
  return {
    head: pick('head'),
    top: pick('top'),
    hair: pick('hair'),
    hairColor: colour !== undefined && catalogue.hairColours.includes(colour) ? colour : DEFAULT_LOOK.hairColor,
  };
};

export const equipSkin = (
  progress: Progress,
  catalogue: LookCatalogue,
  worlds: readonly WorldDef[],
  id: string,
): Progress | undefined => {
  const skin = visibleSkins(catalogue, worlds).find((s) => s.id === id);
  if (!skin || !ownsSkin(progress, catalogue, id)) return undefined;
  return progress.look[skin.slot] === id ? progress : { ...progress, look: { ...progress.look, [skin.slot]: id } };
};

export const equipHairColour = (progress: Progress, catalogue: LookCatalogue, colour: string): Progress | undefined => {
  if (!catalogue.hairColours.includes(colour)) return undefined;
  return progress.look.hairColor === colour ? progress : { ...progress, look: { ...progress.look, hairColor: colour } };
};
