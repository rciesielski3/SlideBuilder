import type { SkinCatalogue } from '../content/skins';
import { SOUND_EVENTS, type SoundEvent } from '../content/sounds';
import { createNullSoundPort, type AudioStatus, type SoundPort } from '../platform/audio';
import { createNullHapticsPort, type HapticKind, type HapticsPort } from '../platform/haptics';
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
  /** The last sounds the game asked for, oldest first, whether or not they could be heard. */
  readonly played: () => readonly SoundEvent[];
  /** The last vibrations the game asked for while the switch was on, oldest first, whether or not the device felt them. */
  readonly vibrated: () => readonly HapticKind[];
  /** True between the game starting the ride noise and stopping it, whether or not it could be heard. */
  readonly rideRunning: () => boolean;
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

/** The engine in every build except an e2e one that was not asked for it with ?audio=1; the silent port otherwise. */
export const chooseSoundPort = (search: string, create: () => SoundPort): SoundPort =>
  realAudio(search) ? create() : createNullSoundPort();

const PLAY_LOG_SIZE = 100;
const playLog: SoundEvent[] = [];

/** Notes every requested sound for the e2e specs, even when the port is silent; production builds pass the port through. */
export const withPlayLog = (port: SoundPort): SoundPort =>
  DEBUG
    ? {
        ...port,
        play: (event): void => {
          playLog.push(event);
          if (playLog.length > PLAY_LOG_SIZE) playLog.shift();
          port.play(event);
        },
      }
    : port;

/** The plugin port in every build except an e2e one, where the plugin is never touched. */
export const chooseHapticsPort = (create: () => HapticsPort): HapticsPort =>
  import.meta.env.MODE !== 'e2e' ? create() : createNullHapticsPort();

const vibrationLog: HapticKind[] = [];

/** Notes every vibration the switch lets through for the e2e specs, even when the port does nothing; production builds pass the port through. */
export const withHapticLog = (port: HapticsPort): HapticsPort => {
  if (!DEBUG) return port;
  let enabled = true;
  return {
    fire: (kind): void => {
      if (enabled) {
        vibrationLog.push(kind);
        if (vibrationLog.length > PLAY_LOG_SIZE) vibrationLog.shift();
      }
      port.fire(kind);
    },
    setEnabled: (next): void => {
      enabled = next;
      port.setEnabled(next);
    },
  };
};

let rideRunning = false;

/** The ride noise controls the scene gets; dev and e2e builds note whether the game has it running. */
export const withRideLog = (port: SoundPort): Pick<SoundPort, 'startRide' | 'setRideSpeed' | 'stopRide'> =>
  DEBUG
    ? {
        startRide: (): void => {
          rideRunning = true;
          port.startRide();
        },
        setRideSpeed: (speed): void => {
          port.setRideSpeed(speed);
        },
        stopRide: (fadeS): void => {
          rideRunning = false;
          port.stopRide(fadeS);
        },
      }
    : port;

/** `play` is what the game plays on, sound and vibration together; it defaults to the sound port alone. */
export const publishAudio = (port: SoundPort, play: (event: SoundEvent) => void = port.play): void => {
  if (!DEBUG) return;
  window.slideBuilderAudio = {
    played: (): readonly SoundEvent[] => [...playLog],
    vibrated: (): readonly HapticKind[] => [...vibrationLog],
    rideRunning: (): boolean => rideRunning,
    status: (): AudioStatus => port.status(),
    playSound: (event): void => {
      if ((SOUND_EVENTS as readonly string[]).includes(event)) play(event as SoundEvent);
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
