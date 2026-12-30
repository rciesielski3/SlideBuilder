import {
  addPack,
  PACK_IDS,
  equipHairColour,
  equipSkin,
  replaceKnownPacks,
  resetProgress,
  samePacks,
  unlockSkin,
  type LevelRef,
  type Progress,
  type WorldDef,
} from '../../core';
import { CATALOGUE, type SkinCatalogue } from '../../content/skins';
import type { ExternalLink } from '../../platform/externalLinks';
import type { Purchases, SyncOutcome } from '../../platform/purchases';
import type { SoundEvent } from '../../content/sounds';
import type { Locale } from '../locale';
import { effectOf, HOME, reduceMenu, shopEffect, type MenuEvent, type MenuState } from './menuFlow';
import type { AudioSettings } from './settingsView';
import { needsFollowUp } from './shop';
import { menuSound } from './soundFor';

export type SceneKey = 'menu' | 'ride';

export interface Launch {
  readonly ref: LevelRef;
  readonly progress: Progress;
}

export interface Navigator {
  readonly state: () => MenuState;
  readonly scene: () => SceneKey;
  readonly progress: () => Progress;
  /** The switches the settings screen shows; undefined while it hides them. */
  readonly audio: () => AudioSettings | undefined;
  readonly setProgress: (progress: Progress) => void;
  readonly launch: () => Launch | undefined;
  /** Returns whether the menu has to be drawn again. */
  readonly dispatch: (event: MenuEvent) => boolean;
  /** Takes over what Google Play says is owned, without a word to the player; never rejects. */
  readonly sync: () => Promise<void>;
  /** The game came back from the background: the grown-ups area closes unless a purchase is under way, then a sync. */
  readonly resume: () => void;
  /** Called after work that finished later changed what the menu shows; returns how to stop listening. */
  readonly onChange: (listener: () => void) => () => void;
}

export interface NavigatorDeps {
  readonly worlds: readonly WorldDef[];
  readonly progress: Progress;
  readonly show: (next: SceneKey, previous: SceneKey) => void;
  readonly pickLanguage: (locale: Locale) => void;
  /** Without it the settings screen has no sound and vibration switches. */
  readonly audio?: AudioSettings;
  readonly saveSetting?: (patch: Partial<AudioSettings>) => void;
  readonly saveProgress: (progress: Progress) => void;
  /** Without it the menu is silent. */
  readonly play?: (event: SoundEvent) => void;
  readonly openLink: (link: ExternalLink) => void;
  readonly year: () => number;
  readonly purchases: Purchases;
  readonly teaser?: boolean;
  readonly catalogue?: SkinCatalogue;
}

const sceneOf = (state: MenuState): SceneKey => (state.screen === 'level' ? 'ride' : 'menu');

export const createNavigator = ({
  worlds,
  progress: initial,
  show,
  pickLanguage,
  audio: initialAudio,
  saveSetting,
  saveProgress,
  play,
  openLink,
  year,
  purchases,
  teaser = false,
  catalogue = CATALOGUE,
}: NavigatorDeps): Navigator => {
  let state: MenuState = HOME;
  let progress = initial;
  let audio = initialAudio;
  // kept for the session only: the world map opens where the player last played
  let lastWorldId: string | undefined;
  const reduce = (event: MenuEvent): MenuState =>
    reduceMenu(state, event, worlds, progress, year(), { teaser, lastWorldId, catalogue });
  // buy and restore calls still unanswered, also those of a keys screen the player has left
  let inFlight = 0;
  // a purchase started since the last resume: the Play sheet that just closed is what the resume belongs to
  let purchaseSinceResume = false;
  const listeners = new Set<() => void>();

  const changed = (): void => {
    for (const listener of listeners) listener();
  };

  // Play may answer with a stale empty list, so a pack goes only after two synced answers in a row without it,
  // and a pack bought in this session stays until the next start.
  const boughtHere = new Set<string>();
  let missedOnce = new Set<string>();

  // a result may arrive after the player left the keys screen, so it is applied to the progress as it is by then
  const takePacks = (outcome: SyncOutcome): void => {
    if (outcome.status !== 'synced') return;
    const absent = progress.packs.filter((id) => PACK_IDS.includes(id) && !outcome.packs.includes(id));
    const kept = absent.filter((id) => boughtHere.has(id) || !missedOnce.has(id));
    missedOnce = new Set(kept.filter((id) => !boughtHere.has(id)));
    const next = replaceKnownPacks(progress, [...kept, ...outcome.packs]);
    if (samePacks(next, progress)) return;
    progress = next;
    saveProgress(progress);
  };

  const sync = async (): Promise<void> => {
    takePacks(await purchases.sync());
    changed();
  };

  const settle = (event: MenuEvent): void => {
    state = reduce(event);
    changed();
  };

  const carryOut = (effect: 'prices' | 'buy' | 'restore', event: MenuEvent): void => {
    if (effect === 'prices') {
      void purchases.prices().then((outcome) => {
        settle({ type: 'pricesLoaded', outcome });
      });
      return;
    }
    inFlight++;
    if (effect === 'buy') purchaseSinceResume = true;
    if (effect === 'restore') {
      void purchases.sync().then((outcome) => {
        inFlight--;
        takePacks(outcome);
        settle({ type: 'restored', outcome });
      });
      return;
    }
    if (event.type !== 'buy') return;
    void purchases.buy(event.packId).then((outcome) => {
      inFlight--;
      // no sheet was shown, so no resume is coming for this purchase
      if (outcome.status === 'unavailable' || outcome.status === 'failed') purchaseSinceResume = false;
      if (outcome.status === 'purchased') {
        boughtHere.add(outcome.packId);
        progress = addPack(progress, outcome.packId);
        saveProgress(progress);
      }
      settle({ type: 'bought', outcome });
      if (needsFollowUp(outcome)) void sync();
    });
  };

  const resume = (): void => {
    const afterPurchase = purchaseSinceResume;
    purchaseSinceResume = false;
    if (inFlight === 0 && !afterPurchase) settle({ type: 'leaveArea' });
    void sync();
  };

  return {
    sync,
    resume,
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    state: () => state,
    scene: () => sceneOf(state),
    progress: () => progress,
    audio: () => audio,
    setProgress: (next): void => {
      progress = next;
    },
    launch: (): Launch | undefined => (state.screen === 'level' ? { ref: state.ref, progress } : undefined),
    dispatch: (event): boolean => {
      if ((event.type === 'buy' || event.type === 'restore') && inFlight > 0) return false;
      const effect = effectOf(state, event);
      const next = reduce(event);
      let acted = next !== state || (effect !== undefined && effect !== 'wear');
      if (event.type === 'language' && effect === 'language') pickLanguage(event.locale);
      if (event.type === 'toggle' && effect === 'toggle' && audio) {
        audio = { ...audio, [event.setting]: !audio[event.setting] };
        saveSetting?.({ [event.setting]: audio[event.setting] });
      }
      if (event.type === 'open' && effect === 'open') openLink(event.link);
      if (effect === 'reset') {
        progress = resetProgress(progress);
        lastWorldId = undefined;
        saveProgress(progress);
      }
      if (effect === 'wear') {
        const worn =
          event.type === 'wear'
            ? equipSkin(progress, catalogue, worlds, event.id)
            : event.type === 'wearColour'
              ? equipHairColour(progress, catalogue, event.colour)
              : undefined;
        if (worn && worn !== progress) {
          progress = worn;
          acted = true;
          saveProgress(progress);
        }
      }
      if (effect === 'useKey' && state.screen === 'look' && state.unlocking !== undefined) {
        const opened = unlockSkin(progress, catalogue, worlds, state.unlocking);
        if (opened) {
          progress = opened;
          saveProgress(progress);
        }
      }
      const sound = acted ? menuSound(event) : undefined;
      if (sound) play?.(sound);
      const shop = shopEffect(state, next, event);
      if (next === state) return effect !== undefined;
      const previous = sceneOf(state);
      state = next;
      if (next.screen === 'level') lastWorldId = next.ref.worldId;
      if (shop) {
        // coming back to the screen while an earlier purchase is still open keeps its buttons shut
        if (shop === 'prices' && inFlight > 0) state = reduce({ type: 'working' });
        carryOut(shop, event);
      }
      if (sceneOf(next) !== previous) show(sceneOf(next), previous);
      return true;
    },
  };
};
