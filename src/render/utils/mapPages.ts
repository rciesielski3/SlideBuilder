import type { WorldDef } from '../../core';

export const CARDS_PER_PAGE = 3;

/** Every card of the world map: the worlds and, when shown, the new-world card. */
export const mapCardCount = (worlds: readonly WorldDef[], teaser = false): number => worlds.length + (teaser ? 1 : 0);

export const pageCount = (cards: number, perPage: number): number => Math.max(1, Math.ceil(cards / perPage));

export const clampPage = (page: number, cards: number, perPage: number): number =>
  Math.min(Math.max(0, page), pageCount(cards, perPage) - 1);

/** The page that holds the card at `index`; the first page for a card that is not there. */
export const pageOfCard = (index: number, perPage: number): number => Math.floor(Math.max(0, index) / perPage);

export const mapPageCount = (cards: number): number => pageCount(cards, CARDS_PER_PAGE);

export const clampMapPage = (page: number, cards: number): number => clampPage(page, cards, CARDS_PER_PAGE);

export const SWIPE = { share: 1 / 6, resistance: 0.3 } as const;

const hasPage = (page: number, pages: number): boolean => page >= 0 && page < pages;

/** How far the page stands from rest under a finger that moved `dx`; it drags its feet where no page follows. */
export const swipeOffset = (dx: number, page: number, pages: number): number =>
  hasPage(page - Math.sign(dx), pages) ? dx : dx * SWIPE.resistance;

/** Which neighbour a release settles on, by distance alone; 0 returns to the current page. */
export const swipeStep = (dx: number, page: number, pages: number, width: number): -1 | 0 | 1 => {
  if (Math.abs(dx) <= width * SWIPE.share) return 0;
  const step = dx < 0 ? 1 : -1;
  return hasPage(page + step, pages) ? step : 0;
};

export const mapPageOfWorld = (worlds: readonly WorldDef[], worldId: string | undefined): number =>
  pageOfCard(
    worlds.findIndex((w) => w.id === worldId),
    CARDS_PER_PAGE,
  );
