import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';

export const lockLandscape = async (): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;
  // the manifest already locks, and the game lays out in any aspect ratio, so a rejection is harmless
  await ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => undefined);
};
