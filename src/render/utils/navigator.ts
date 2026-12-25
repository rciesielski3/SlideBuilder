import {
  equipHairColour,
  equipSkin,
  resetProgress,
  unlockSkin,
  type LevelRef,
  type Progress,
  type WorldDef,
} from '../../core';
import { CATALOGUE } from '../../content/skins';
import type { ExternalLink } from '../../platform/externalLinks';
import type { Locale } from '../locale';
import { effectOf, HOME, reduceMenu, type MenuEvent, type MenuState } from './menuFlow';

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
  /** Returns whether the menu has to be drawn again. */
  readonly dispatch: (event: MenuEvent) => boolean;
}

export interface NavigatorDeps {
  readonly worlds: readonly WorldDef[];
  readonly progress: Progress;
  readonly show: (next: SceneKey, previous: SceneKey) => void;
  readonly pickLanguage: (locale: Locale) => void;
  readonly saveProgress: (progress: Progress) => void;
  readonly openLink: (link: ExternalLink) => void;
  readonly year: () => number;
}

const sceneOf = (state: MenuState): SceneKey => (state.screen === 'level' ? 'ride' : 'menu');

export const createNavigator = ({
  worlds,
  progress: initial,
  show,
  pickLanguage,
  saveProgress,
  openLink,
  year,
}: NavigatorDeps): Navigator => {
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
      const effect = effectOf(state, event);
      const next = reduceMenu(state, event, worlds, progress, year());
      if (event.type === 'language' && effect === 'language') pickLanguage(event.locale);
      if (event.type === 'open' && effect === 'open') openLink(event.link);
      if (effect === 'reset') {
        progress = resetProgress(progress);
        saveProgress(progress);
      }
      if (effect === 'wear') {
        const worn =
          event.type === 'wear'
            ? equipSkin(progress, CATALOGUE, worlds, event.id)
            : event.type === 'wearColour'
              ? equipHairColour(progress, CATALOGUE, event.colour)
              : undefined;
        if (worn && worn !== progress) {
          progress = worn;
          saveProgress(progress);
        }
      }
      if (effect === 'useKey' && state.screen === 'look' && state.unlocking !== undefined) {
        const opened = unlockSkin(progress, CATALOGUE, worlds, state.unlocking);
        if (opened) {
          progress = opened;
          saveProgress(progress);
        }
      }
      if (next === state) return effect !== undefined;
      const previous = sceneOf(state);
      state = next;
      if (sceneOf(next) !== previous) show(sceneOf(next), previous);
      return true;
    },
  };
};
