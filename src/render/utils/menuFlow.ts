import type { ExternalLink } from '../../platform/externalLinks';
import type { BuyOutcome, PricesOutcome, SyncOutcome } from '../../platform/purchases';
import type { Locale } from '../locale';
import { isAdultYear, YEAR_DIGITS } from './ageGate';
import type { UiKey } from '../uiStrings';
import type { LookTab } from './lookLayout';
import { clampLookPage, shownSkins, wornPage } from './lookPages';
import { clampMapPage, mapCardCount, mapPageOfWorld } from './mapPages';
import { buyMessage, priceState, restoreMessage, type PriceState } from './shop';
import { CATALOGUE, type SkinCatalogue } from '../../content/skins';
import {
  hasProgressToReset,
  isLevelUnlocked,
  isWorldUnlocked,
  ownsSkin,
  packOffers,
  visibleSkins,
  type LevelRef,
  type Progress,
  type WorldDef,
} from '../../core';

export type MenuState =
  | { readonly screen: 'home' }
  | { readonly screen: 'worldMap'; readonly page: number }
  | { readonly screen: 'levelSelect'; readonly worldId: string }
  | { readonly screen: 'level'; readonly ref: LevelRef }
  | { readonly screen: 'settings'; readonly confirmingReset: boolean }
  | { readonly screen: 'look'; readonly tab: LookTab; readonly page: number; readonly unlocking?: string }
  | { readonly screen: 'gate'; readonly digits: string }
  | { readonly screen: 'adults' }
  | {
      readonly screen: 'keys';
      readonly prices: PriceState;
      /** A purchase or a restore is under way, so none can start. */
      readonly busy: boolean;
      readonly message?: UiKey;
    }
  | { readonly screen: 'about' | 'privacy' | 'licences' };

export type MenuEvent =
  | { readonly type: 'play' }
  | { readonly type: 'world'; readonly worldId: string }
  | { readonly type: 'level'; readonly index: number }
  | { readonly type: 'nextWorld' }
  | { readonly type: 'openWorld'; readonly worldId: string }
  | { readonly type: 'mapPage'; readonly page: number }
  | { readonly type: 'back' }
  | { readonly type: 'settings' | 'askReset' | 'reset' | 'about' | 'look' }
  | { readonly type: 'keys' | 'retryPrices' | 'restore' | 'working' | 'leaveArea' }
  | { readonly type: 'buy'; readonly packId: string }
  | { readonly type: 'pricesLoaded'; readonly outcome: PricesOutcome }
  | { readonly type: 'bought'; readonly outcome: BuyOutcome }
  | { readonly type: 'restored'; readonly outcome: SyncOutcome }
  | { readonly type: 'lookTab'; readonly tab: LookTab }
  | { readonly type: 'lookPage'; readonly page: number }
  | { readonly type: 'wear' | 'locked'; readonly id: string }
  | { readonly type: 'useKey' }
  | { readonly type: 'wearColour'; readonly colour: string }
  | { readonly type: 'page'; readonly page: 'privacy' | 'licences' }
  | { readonly type: 'gate' | 'erase' | 'submit' }
  | { readonly type: 'digit'; readonly digit: string }
  | { readonly type: 'open'; readonly link: ExternalLink }
  | { readonly type: 'language'; readonly locale: Locale }
  | { readonly type: 'toggle'; readonly setting: 'sound' | 'vibration' };

export const worldAfter = (worlds: readonly WorldDef[], worldId: string): WorldDef | undefined => {
  const index = worlds.findIndex((w) => w.id === worldId);
  return index === -1 ? undefined : worlds[index + 1];
};

export const HOME: MenuState = { screen: 'home' };
const SETTINGS: MenuState = { screen: 'settings', confirmingReset: false };

export interface MenuContext {
  /** Whether the new-world card takes a place on the map. */
  readonly teaser?: boolean;
  /** The world a level was last entered in, this session. */
  readonly lastWorldId?: string | undefined;
  /** What the Look screen shows; the game's own unless a test brings another. */
  readonly catalogue?: SkinCatalogue;
}

// a tab opens on the page of what the rider wears in it
const lookAt = (
  tab: LookTab,
  catalogue: SkinCatalogue,
  worlds: readonly WorldDef[],
  progress: Progress,
): MenuState => ({
  screen: 'look',
  tab,
  page: wornPage(catalogue, worlds, progress, tab),
});

const mapAt = (worlds: readonly WorldDef[], worldId: string | undefined): MenuState => ({
  screen: 'worldMap',
  page: mapPageOfWorld(worlds, worldId),
});

// opened from home: where the player last played, otherwise as far as they have got
const openingWorld = (
  worlds: readonly WorldDef[],
  progress: Progress,
  lastWorldId: string | undefined,
): string | undefined =>
  lastWorldId !== undefined && isWorldUnlocked(worlds, lastWorldId, progress)
    ? lastWorldId
    : worlds.findLast((w) => isWorldUnlocked(worlds, w.id, progress))?.id;

// an open confirmation blocks everything under it
const inSettings = (state: MenuState): boolean => state.screen === 'settings' && !state.confirmingReset;

// an open key window blocks everything under it
const lookOpen = (state: MenuState): state is Extract<MenuState, { screen: 'look' }> =>
  state.screen === 'look' && state.unlocking === undefined;

const KEYS_OPEN: MenuState = { screen: 'keys', prices: { status: 'loading' }, busy: false };

const canBuy = (
  state: Extract<MenuState, { screen: 'keys' }>,
  packId: string,
  worlds: readonly WorldDef[],
  progress: Progress,
): boolean => {
  if (state.busy || state.prices.status !== 'ready' || state.prices.prices[packId] === undefined) return false;
  const { offers } = packOffers(progress, CATALOGUE, worlds);
  return Object.hasOwn(offers, packId) && offers[packId as keyof typeof offers].state === 'available';
};

/** What an event does besides moving between screens; the navigator carries it out. */
export const effectOf = (
  state: MenuState,
  event: MenuEvent,
): 'language' | 'toggle' | 'reset' | 'wear' | 'open' | 'useKey' | undefined => {
  if (event.type === 'useKey' && state.screen === 'look' && state.unlocking !== undefined) return 'useKey';
  if (event.type === 'open' && state.screen === 'adults') return 'open';
  if (event.type === 'language' && inSettings(state)) return 'language';
  if (event.type === 'toggle' && inSettings(state)) return 'toggle';
  if (event.type === 'reset' && state.screen === 'settings' && state.confirmingReset) return 'reset';
  if ((event.type === 'wear' || event.type === 'wearColour') && lookOpen(state)) return 'wear';
  return undefined;
};

export type ShopEffect = 'prices' | 'buy' | 'restore';

/** The asynchronous work a step into or inside the keys screen asks for; the navigator carries it out. */
export const shopEffect = (before: MenuState, after: MenuState, event: MenuEvent): ShopEffect | undefined => {
  if (after.screen !== 'keys') return undefined;
  if (event.type === 'keys' && before.screen === 'adults') return 'prices';
  if (before.screen !== 'keys' || before.busy) return undefined;
  if (event.type === 'retryPrices' && before.prices.status === 'unavailable') return 'prices';
  if (event.type === 'buy' && after.busy) return 'buy';
  if (event.type === 'restore' && after.busy) return 'restore';
  return undefined;
};

// at home the app takes Back over: first press shows the exit hint, the second one exits
export const handlesBack = (state: MenuState): boolean => state.screen !== 'home';

export const reduceMenu = (
  state: MenuState,
  event: MenuEvent,
  worlds: readonly WorldDef[],
  progress: Progress,
  // the current year; without it nobody passes the gate
  year = Number.NaN,
  map: MenuContext = {},
): MenuState => {
  const { catalogue = CATALOGUE } = map;
  switch (event.type) {
    case 'play':
      return state.screen === 'home' ? mapAt(worlds, openingWorld(worlds, progress, map.lastWorldId)) : state;
    case 'mapPage': {
      if (state.screen !== 'worldMap') return state;
      const page = clampMapPage(event.page, mapCardCount(worlds, map.teaser));
      return page === state.page ? state : { screen: 'worldMap', page };
    }
    case 'world':
      return state.screen === 'worldMap' && isWorldUnlocked(worlds, event.worldId, progress)
        ? { screen: 'levelSelect', worldId: event.worldId }
        : state;
    case 'level': {
      if (state.screen !== 'levelSelect') return state;
      const ref = { worldId: state.worldId, levelIndex: event.index };
      return isLevelUnlocked(worlds, ref.worldId, ref.levelIndex, progress) ? { screen: 'level', ref } : state;
    }
    case 'nextWorld': {
      if (state.screen !== 'level') return state;
      const following = worldAfter(worlds, state.ref.worldId);
      return following && isWorldUnlocked(worlds, following.id, progress)
        ? { screen: 'levelSelect', worldId: following.id }
        : mapAt(worlds, state.ref.worldId);
    }
    case 'openWorld':
      return state.screen === 'level' && isWorldUnlocked(worlds, event.worldId, progress)
        ? { screen: 'levelSelect', worldId: event.worldId }
        : state;
    case 'settings':
      return state.screen === 'home' ? SETTINGS : state;
    case 'askReset':
      return inSettings(state) && hasProgressToReset(progress) ? { screen: 'settings', confirmingReset: true } : state;
    case 'reset':
      return effectOf(state, event) === 'reset' ? SETTINGS : state;
    case 'look':
      return state.screen === 'home' ? lookAt('head', catalogue, worlds, progress) : state;
    case 'lookTab':
      return lookOpen(state) && state.tab !== event.tab ? lookAt(event.tab, catalogue, worlds, progress) : state;
    case 'lookPage': {
      if (!lookOpen(state)) return state;
      const page = clampLookPage(event.page, shownSkins(catalogue, worlds, state.tab).length, state.tab);
      return page === state.page ? state : { ...state, page };
    }
    case 'locked':
      return lookOpen(state) &&
        visibleSkins(catalogue, worlds).some((s) => s.id === event.id) &&
        !ownsSkin(progress, catalogue, event.id)
        ? { ...state, unlocking: event.id }
        : state;
    case 'useKey':
      return effectOf(state, event) === 'useKey' && state.screen === 'look'
        ? { screen: 'look', tab: state.tab, page: state.page }
        : state;
    case 'wear':
    case 'wearColour':
      return state;
    case 'leaveArea':
      return state.screen === 'gate' || state.screen === 'adults' || state.screen === 'keys' ? SETTINGS : state;
    case 'about':
      return inSettings(state) ? { screen: 'about' } : state;
    case 'gate':
      return inSettings(state) ? { screen: 'gate', digits: '' } : state;
    case 'digit':
      return state.screen === 'gate' && /^\d$/.test(event.digit) && state.digits.length < YEAR_DIGITS
        ? { screen: 'gate', digits: state.digits + event.digit }
        : state;
    case 'erase':
      return state.screen === 'gate' && state.digits !== ''
        ? { screen: 'gate', digits: state.digits.slice(0, -1) }
        : state;
    // a wrong or unfinished year shuts the window and says nothing
    case 'submit':
      if (state.screen !== 'gate' || state.digits.length < YEAR_DIGITS) return state;
      return isAdultYear(state.digits, year) ? { screen: 'adults' } : SETTINGS;
    case 'open':
      return state;
    case 'keys':
      return state.screen === 'adults' ? KEYS_OPEN : state;
    case 'retryPrices':
      return state.screen === 'keys' && !state.busy && state.prices.status === 'unavailable'
        ? { ...state, prices: { status: 'loading' } }
        : state;
    case 'buy':
      return state.screen === 'keys' && canBuy(state, event.packId, worlds, progress)
        ? { screen: 'keys', prices: state.prices, busy: true }
        : state;
    case 'restore':
      return state.screen === 'keys' && !state.busy ? { screen: 'keys', prices: state.prices, busy: true } : state;
    case 'working':
      return state.screen === 'keys' && !state.busy ? { ...state, busy: true } : state;
    case 'pricesLoaded':
      return state.screen === 'keys' ? { ...state, prices: priceState(event.outcome) } : state;
    case 'bought':
    case 'restored': {
      if (state.screen !== 'keys') return state;
      const message = event.type === 'bought' ? buyMessage(event.outcome) : restoreMessage(event.outcome);
      return { screen: 'keys', prices: state.prices, busy: false, ...(message && { message }) };
    }
    case 'page':
      return state.screen === 'about' ? { screen: event.page } : state;
    case 'language':
    case 'toggle':
      return state;
    case 'back':
      switch (state.screen) {
        case 'home':
          return state;
        case 'worldMap':
          return HOME;
        case 'levelSelect':
          return mapAt(worlds, state.worldId);
        case 'level':
          return { screen: 'levelSelect', worldId: state.ref.worldId };
        case 'settings':
          return state.confirmingReset ? SETTINGS : HOME;
        case 'look':
          return state.unlocking === undefined ? HOME : { screen: 'look', tab: state.tab, page: state.page };
        case 'keys':
          return { screen: 'adults' };
        case 'about':
        case 'gate':
        case 'adults':
          return SETTINGS;
        case 'privacy':
        case 'licences':
          return { screen: 'about' };
      }
  }
};
