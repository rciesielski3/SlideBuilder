export interface DebugState {
  readonly scene: string;
  readonly outcome?: string;
  readonly score?: number;
  readonly ragdollFrames: number;
}

declare global {
  interface Window {
    slideBuilder?: DebugState;
  }
}

export const publishState = (state: DebugState): void => {
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') window.slideBuilder = state;
};
