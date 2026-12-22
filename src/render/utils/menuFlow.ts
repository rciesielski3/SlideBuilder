import { isLevelUnlocked, isWorldUnlocked, type LevelRef, type Progress, type WorldDef } from '../../core';

export type MenuState =
  | { readonly screen: 'home'; readonly settingsOpen: boolean }
  | { readonly screen: 'worldMap' }
  | { readonly screen: 'levelSelect'; readonly worldId: string }
  | { readonly screen: 'level'; readonly ref: LevelRef };

export type MenuEvent =
  | { readonly type: 'play' }
  | { readonly type: 'settings' }
  | { readonly type: 'closeSettings' }
  | { readonly type: 'world'; readonly worldId: string }
  | { readonly type: 'level'; readonly index: number }
  | { readonly type: 'nextWorld' }
  | { readonly type: 'back' };

export const worldAfter = (worlds: readonly WorldDef[], worldId: string): WorldDef | undefined => {
  const index = worlds.findIndex((w) => w.id === worldId);
  return index === -1 ? undefined : worlds[index + 1];
};

export const HOME: MenuState = { screen: 'home', settingsOpen: false };

// at home the app takes Back over: first press shows the exit hint, the second one exits
export const handlesBack = (state: MenuState): boolean => state.screen !== 'home' || state.settingsOpen;

export const reduceMenu = (
  state: MenuState,
  event: MenuEvent,
  worlds: readonly WorldDef[],
  progress: Progress,
): MenuState => {
  switch (event.type) {
    case 'play':
      return state.screen === 'home' && !state.settingsOpen ? { screen: 'worldMap' } : state;
    case 'settings':
      return state.screen === 'home' ? { screen: 'home', settingsOpen: true } : state;
    case 'closeSettings':
      return state.screen === 'home' && state.settingsOpen ? HOME : state;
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
    case 'back':
      switch (state.screen) {
        case 'home':
          return state.settingsOpen ? HOME : state;
        case 'worldMap':
          return HOME;
        case 'levelSelect':
          return { screen: 'worldMap' };
        case 'level':
          return { screen: 'levelSelect', worldId: state.ref.worldId };
      }
  }
};
