import type { WorldDef } from '../../core';

export const CARDS_PER_PAGE = 3;

/** Every card of the world map: the worlds and, when shown, the new-world card. */
export const mapCardCount = (worlds: readonly WorldDef[], teaser = false): number => worlds.length + (teaser ? 1 : 0);

export const mapPageCount = (cards: number): number => Math.max(1, Math.ceil(cards / CARDS_PER_PAGE));

export const clampMapPage = (page: number, cards: number): number =>
  Math.min(Math.max(0, page), mapPageCount(cards) - 1);

export const mapPageOfWorld = (worlds: readonly WorldDef[], worldId: string | undefined): number =>
  Math.floor(
    Math.max(
      0,
      worlds.findIndex((w) => w.id === worldId),
    ) / CARDS_PER_PAGE,
  );
