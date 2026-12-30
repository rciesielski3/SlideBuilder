import type { SkinCatalogue } from '../content/skins';
import { SOUND_EVENTS, type SoundEvent } from '../content/sounds';
import type { AudioStatus, SoundPort } from '../platform/audio';
import type { Purchases } from '../platform/purchases';
import type { DebugState, MenuDebugState } from './debugTypes';

declare global {
  interface Window {
    slideBuilder?: DebugState | MenuDebugState;
    slideBuilderPurchases?: Purchases;
    slideBuilderCatalogue?: SkinCatalogue;
    slideBuilderAudio?: AudioDebug;
  }
}

/** Sound controls for checking latency and background behaviour on a device; dev and e2e builds only. */
export interface AudioDebug {
  readonly status: () => AudioStatus;
  readonly playSound: (event: string) => void;
  readonly startRide: () => void;
  readonly setRideSpeed: (speed: number) => void;
  readonly stopRide: () => void;
}

export const DEBUG = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

/** A fake Google Play the e2e specs plant before the app boots; production builds never look for one. */
export const debugPurchases = (): Purchases | undefined => (DEBUG ? window.slideBuilderPurchases : undefined);

/** A catalogue the e2e specs plant to get more things than the game has, so the Look screen pages; production builds never look for one. */
export const debugCatalogue = (): SkinCatalogue | undefined => (DEBUG ? window.slideBuilderCatalogue : undefined);

/** E2e builds stay silent unless the page is opened with ?audio=1; every other build plays. */
export const realAudio = (search: string): boolean =>
  import.meta.env.MODE !== 'e2e' || new URLSearchParams(search).get('audio') === '1';

export const publishAudio = (port: SoundPort): void => {
  if (!DEBUG) return;
  window.slideBuilderAudio = {
    status: (): AudioStatus => port.status(),
    playSound: (event): void => {
      if ((SOUND_EVENTS as readonly string[]).includes(event)) port.play(event as SoundEvent);
    },
    startRide: (): void => {
      port.startRide();
    },
    setRideSpeed: (speed): void => {
      port.setRideSpeed(speed);
    },
    stopRide: (): void => {
      port.stopRide();
    },
  };
};

export const publishState = (state: DebugState | MenuDebugState): void => {
  if (DEBUG) window.slideBuilder = state;
};

export const logRideTime = (ms: number): void => {
  // eslint-disable-next-line no-console -- read over remote debugging when timing crashes on a phone
  if (DEBUG) console.info(`ride computed in ${ms.toFixed(1)} ms`);
};

export const logRagdollTime = (ms: number): void => {
  // eslint-disable-next-line no-console -- read over remote debugging when timing crashes on a phone
  if (DEBUG) console.info(`ragdoll computed in ${ms.toFixed(1)} ms`);
};

export const logRagdollWorkerError = (error: unknown): void => {
  // eslint-disable-next-line no-console -- worker failures must be visible in every build
  console.error('ragdoll worker failed', error);
};
