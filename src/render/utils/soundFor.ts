import type { SoundEvent } from '../../content/sounds';
import type { PieceKind } from '../../core';
import type { ButtonId, FlowEvent, FlowState } from './flow';
import type { MenuEvent } from './menuFlow';

/**
 * The sound of a menu event the navigator accepted. Whether it was accepted is the navigator's call, so a
 * button that does nothing stays silent. Every event type is listed on purpose: a new one forces a decision.
 */
export const menuSound = (event: MenuEvent): SoundEvent | undefined => {
  switch (event.type) {
    // answers that arrive later, not a touch
    case 'working':
    case 'pricesLoaded':
    case 'bought':
    case 'restored':
    case 'leaveArea':
      return undefined;
    case 'play':
    case 'world':
    case 'level':
    case 'nextWorld':
    case 'openWorld':
    case 'mapPage':
    case 'back':
    case 'settings':
    case 'askReset':
    case 'reset':
    case 'about':
    case 'look':
    case 'keys':
    case 'retryPrices':
    case 'restore':
    case 'buy':
    case 'lookTab':
    case 'lookPage':
    case 'wear':
    case 'locked':
    case 'useKey':
    case 'wearColour':
    case 'page':
    case 'gate':
    case 'erase':
    case 'submit':
    case 'digit':
    case 'open':
    case 'language':
    case 'toggle':
      return 'tap';
  }
};

const buttonSound = (
  previous: FlowState,
  button: ButtonId | undefined,
  next: FlowState,
  dialogChanged: boolean,
): SoundEvent | undefined => {
  const moved = next !== previous;
  const edited = next.draft !== previous.draft;
  switch (button) {
    case undefined:
      return undefined;
    case 'undo':
      return edited ? 'undo' : undefined;
    case 'clear':
    case 'confirm':
      if (edited) return 'trash';
      return button === 'clear' && moved ? 'tap' : undefined;
    case 'ride':
      return previous.screen === 'build' && next.screen === 'playing' ? 'start' : undefined;
    case 'cancel':
    case 'build':
    case 'levels':
    case 'next':
    case 'back':
      return moved ? 'tap' : undefined;
    case 'later':
    case 'wear':
    case 'go':
      return dialogChanged ? 'tap' : undefined;
    default:
      button satisfies PieceKind;
      return edited ? 'place' : undefined;
  }
};

/** The sound of one tap on the build and result screens, from what it changed; at most one sound per tap. */
export const flowSound = (
  previous: FlowState,
  event: FlowEvent,
  next: FlowState,
  dialogChanged: boolean,
): SoundEvent | undefined => {
  switch (event.type) {
    case 'tick':
    case 'crashFailed':
      return undefined;
    case 'back':
      return next !== previous ? 'tap' : undefined;
    case 'tap':
      return buttonSound(previous, event.button, next, dialogChanged);
  }
};
