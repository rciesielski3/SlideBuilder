import type { DebugState } from './debugTypes';

declare global {
  interface Window {
    slideBuilder?: DebugState;
  }
}

const DEBUG = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

export const publishState = (state: DebugState): void => {
  if (DEBUG) window.slideBuilder = state;
};

export const logCrashTime = (ms: number): void => {
  // eslint-disable-next-line no-console -- read over remote debugging when timing crashes on a phone
  if (DEBUG) console.info(`crash computed in ${ms.toFixed(1)} ms`);
};
