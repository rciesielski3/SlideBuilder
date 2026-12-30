import type { SoundEvent } from '../../content/sounds';
import { resultDialog, type GameState } from './game';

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

/** The window on screen right now; the next one waits until it is answered. */
export const visiblePrompt = (game: GameState): Prompt | undefined => {
  const dialog = resultDialog(game);
  return dialog && { kind: dialog.window.kind, ref: dialog.window };
};
