import type { Locale } from '../locale';
import type { LookTab } from './lookLayout';
import {
  hasProgressToReset,
  isLevelUnlocked,
  isWorldUnlocked,
  type LevelRef,
  type Progress,
  type WorldDef,
} from '../../core';

export type MenuState =
  | { readonly screen: 'home' }
  | { readonly screen: 'worldMap' }
  | { readonly screen: 'levelSelect'; readonly worldId: string }
  | { readonly screen: 'level'; readonly ref: LevelRef }
  | { readonly screen: 'settings'; readonly confirmingReset: boolean }
  | { readonly screen: 'look'; readonly tab: LookTab }
  | { readonly screen: 'about' | 'privacy' | 'licences' };

export type MenuEvent =
  | { readonly type: 'play' }
  | { readonly type: 'world'; readonly worldId: string }
  | { readonly type: 'level'; readonly index: number }
  | { readonly type: 'nextWorld' }
  | { readonly type: 'back' }
  | { readonly type: 'settings' | 'askReset' | 'reset' | 'about' | 'look' }
  | { readonly type: 'lookTab'; readonly tab: LookTab }
  | { readonly type: 'wear'; readonly id: string }
  | { readonly type: 'wearColour'; readonly colour: string }
  | { readonly type: 'page'; readonly page: 'privacy' | 'licences' }
  | { readonly type: 'language'; readonly locale: Locale };

export const worldAfter = (worlds: readonly WorldDef[], worldId: string): WorldDef | undefined => {
  const index = worlds.findIndex((w) => w.id === worldId);
  return index === -1 ? undefined : worlds[index + 1];
};

export const HOME: MenuState = { screen: 'home' };
const SETTINGS: MenuState = { screen: 'settings', confirmingReset: false };
const LOOK: MenuState = { screen: 'look', tab: 'head' };

// an open confirmation blocks everything under it
const inSettings = (state: MenuState): boolean => state.screen === 'settings' && !state.confirmingReset;

/** What an event does besides moving between screens; the navigator carries it out. */
export const effectOf = (state: MenuState, event: MenuEvent): 'language' | 'reset' | 'wear' | undefined => {
  if (event.type === 'language' && inSettings(state)) return 'language';
  if (event.type === 'reset' && state.screen === 'settings' && state.confirmingReset) return 'reset';
  if ((event.type === 'wear' || event.type === 'wearColour') && state.screen === 'look') return 'wear';
  return undefined;
};

// at home the app takes Back over: first press shows the exit hint, the second one exits
export const handlesBack = (state: MenuState): boolean => state.screen !== 'home';

export const reduceMenu = (
  state: MenuState,
  event: MenuEvent,
  worlds: readonly WorldDef[],
  progress: Progress,
): MenuState => {
  switch (event.type) {
    case 'play':
      return state.screen === 'home' ? { screen: 'worldMap' } : state;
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
        : { screen: 'worldMap' };
    }
    case 'settings':
      return state.screen === 'home' ? SETTINGS : state;
    case 'askReset':
      return inSettings(state) && hasProgressToReset(progress) ? { screen: 'settings', confirmingReset: true } : state;
    case 'reset':
      return effectOf(state, event) === 'reset' ? SETTINGS : state;
    case 'look':
      return state.screen === 'home' ? LOOK : state;
    case 'lookTab':
      return state.screen === 'look' && state.tab !== event.tab ? { screen: 'look', tab: event.tab } : state;
    case 'wear':
    case 'wearColour':
      return state;
    case 'about':
      return inSettings(state) ? { screen: 'about' } : state;
    case 'page':
      return state.screen === 'about' ? { screen: event.page } : state;
    case 'language':
      return state;
    case 'back':
      switch (state.screen) {
        case 'home':
          return state;
        case 'worldMap':
          return HOME;
        case 'levelSelect':
          return { screen: 'worldMap' };
        case 'level':
          return { screen: 'levelSelect', worldId: state.ref.worldId };
        case 'settings':
          return state.confirmingReset ? SETTINGS : HOME;
        case 'look':
          return HOME;
        case 'about':
          return SETTINGS;
        case 'privacy':
        case 'licences':
          return { screen: 'about' };
      }
  }
};
