import type { DebugState } from './debugTypes';

declare global {
  interface Window {
    slideBuilder?: DebugState;
  }
}

export const publishState = (state: DebugState): void => {
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') window.slideBuilder = state;
};
