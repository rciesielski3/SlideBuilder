import type { SoundEvent } from '../../content/sounds';
import type { HapticKind } from '../../platform/haptics';

/** The vibration that goes with a sound event; every event is listed on purpose: a new one forces a decision. */
export const hapticFor = (event: SoundEvent): HapticKind | undefined => {
  switch (event) {
    case 'hopland':
    case 'star1':
    case 'star2':
      return 'light';
    // a fall is funny, not painful: never stronger than medium
    case 'feet':
    case 'fall':
    case 'star3':
      return 'medium';
    case 'reward':
      return 'success';
    case 'tap':
    case 'place':
    case 'undo':
    case 'trash':
    case 'start':
    case 'takeoff':
    case 'world':
    case 'ride':
      return undefined;
  }
};
