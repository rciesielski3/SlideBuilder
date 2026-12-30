import type { SoundEvent } from '../../content/sounds';
import { isScoreReady } from './flow';
import { rewardDialog, type GameState } from './game';

/** `ref` is what the window shows; the same object across frames is the same window, a new one is a new window. */
export type Prompt =
  { readonly kind: 'reward'; readonly ref: object } | { readonly kind: 'world'; readonly ref: object };

/** The sound of a window or banner of the result when it opens. */
export const promptSound = (prompt: Prompt | undefined): Extract<SoundEvent, 'reward' | 'world'> | undefined => {
  switch (prompt?.kind) {
    case undefined:
      return undefined;
    case 'reward':
      return 'reward';
    case 'world':
      return 'world';
  }
};

/** What the result shows to be answered or read right now; the world banner waits until the reward window is closed. */
export const visiblePrompt = (game: GameState): Prompt | undefined => {
  const dialog = rewardDialog(game);
  if (dialog) return { kind: 'reward', ref: dialog.reward };
  const ready = isScoreReady(game.flow) && game.prompt === undefined;
  return ready && game.unlockedWorlds.length > 0 ? { kind: 'world', ref: game.unlockedWorlds } : undefined;
};
