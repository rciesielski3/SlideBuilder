import type { LevelRef, Progress, WorldDef } from '../../core';
import { HOME, reduceMenu, type MenuEvent, type MenuState } from './menuFlow';

export type SceneKey = 'menu' | 'ride';

export interface Launch {
  readonly ref: LevelRef;
  readonly progress: Progress;
}

export interface Navigator {
  readonly state: () => MenuState;
  readonly scene: () => SceneKey;
  readonly progress: () => Progress;
  readonly setProgress: (progress: Progress) => void;
  readonly launch: () => Launch | undefined;
  /** Returns whether the screen changed. */
  readonly dispatch: (event: MenuEvent) => boolean;
}

export interface NavigatorDeps {
  readonly worlds: readonly WorldDef[];
  readonly progress: Progress;
  readonly show: (next: SceneKey, previous: SceneKey) => void;
}

const sceneOf = (state: MenuState): SceneKey => (state.screen === 'level' ? 'ride' : 'menu');

export const createNavigator = ({ worlds, progress: initial, show }: NavigatorDeps): Navigator => {
  let state: MenuState = HOME;
  let progress = initial;
  return {
    state: () => state,
    scene: () => sceneOf(state),
    progress: () => progress,
    setProgress: (next): void => {
      progress = next;
    },
    launch: (): Launch | undefined => (state.screen === 'level' ? { ref: state.ref, progress } : undefined),
    dispatch: (event): boolean => {
      const next = reduceMenu(state, event, worlds, progress);
      if (next === state) return false;
      const previous = sceneOf(state);
      state = next;
      if (sceneOf(next) !== previous) show(sceneOf(next), previous);
      return true;
    },
  };
};
