import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

export interface BackToExitOptions {
  readonly onHint: () => void;
  readonly now: () => number;
  readonly windowMs: number;
}

export const registerBackToExit = ({ onHint, now, windowMs }: BackToExitOptions): (() => void) => {
  if (!Capacitor.isNativePlatform()) return () => undefined;
  let hintedAt = -Infinity;
  const listener = App.addListener('backButton', () => {
    const pressedAt = now();
    if (pressedAt - hintedAt <= windowMs) {
      void App.exitApp();
      return;
    }
    hintedAt = pressedAt;
    onHint();
  });
  return () => {
    void listener.then((handle) => handle.remove());
  };
};
