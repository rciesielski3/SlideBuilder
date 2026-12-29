import type { SkinCatalogue } from '../content/skins';
import type { Purchases } from '../platform/purchases';
import type { DebugState, MenuDebugState } from './debugTypes';

declare global {
  interface Window {
    slideBuilder?: DebugState | MenuDebugState;
    slideBuilderPurchases?: Purchases;
    slideBuilderCatalogue?: SkinCatalogue;
  }
}

export const DEBUG = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

/** A fake Google Play the e2e specs plant before the app boots; production builds never look for one. */
export const debugPurchases = (): Purchases | undefined => (DEBUG ? window.slideBuilderPurchases : undefined);

/** A catalogue the e2e specs plant to get more things than the game has, so the Look screen pages; production builds never look for one. */
export const debugCatalogue = (): SkinCatalogue | undefined => (DEBUG ? window.slideBuilderCatalogue : undefined);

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
