import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// https://capacitorjs.com/docs/apis/app#addlistenerappstatechange-
export const onAppActiveChange = (callback: (active: boolean) => void): (() => void) => {
  if (!Capacitor.isNativePlatform()) {
    const onVisibility = (): void => {
      callback(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
  const listener = App.addListener('appStateChange', ({ isActive }) => {
    callback(isActive);
  });
  return () => {
    void listener.then((handle) => handle.remove());
  };
};

// https://capacitorjs.com/docs/apis/app#getstate
export const initialAppActive = async (): Promise<boolean> => {
  if (!Capacitor.isNativePlatform()) return document.visibilityState !== 'hidden';
  try {
    return (await App.getState()).isActive;
  } catch {
    return true;
  }
};
