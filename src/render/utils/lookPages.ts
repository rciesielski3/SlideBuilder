import type { SkinCatalogue } from '../../content/skins';
import { resolveLook, visibleSkins, type Progress, type WorldDef } from '../../core';
import { LOOK_CARDS, type LookTab } from './lookLayout';
import { clampPage, pageCount, pageOfCard } from './mapPages';

/** The things of one tab that the player can see, in catalogue order. */
export const shownSkins = (
  catalogue: SkinCatalogue,
  worlds: readonly WorldDef[],
  tab: LookTab,
): SkinCatalogue['skins'] => {
  const shown = new Set(visibleSkins(catalogue, worlds).map((s) => s.id));
  return catalogue.skins.filter((s) => s.slot === tab && shown.has(s.id));
};

export const lookPageCount = (cards: number, tab: LookTab): number => pageCount(cards, LOOK_CARDS[tab]);

export const clampLookPage = (page: number, cards: number, tab: LookTab): number =>
  clampPage(page, cards, LOOK_CARDS[tab]);

/** The page that holds what the rider wears in a tab; the first one when it is not among the things shown. */
export const wornPage = (
  catalogue: SkinCatalogue,
  worlds: readonly WorldDef[],
  progress: Progress,
  tab: LookTab,
): number => {
  const worn = resolveLook(progress, catalogue, worlds)[tab];
  return pageOfCard(
    shownSkins(catalogue, worlds, tab).findIndex((s) => s.id === worn),
    LOOK_CARDS[tab],
  );
};
