import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// https://capacitorjs.com/docs/apis/app#addlistenerresume-
export const onAppResume = (callback: () => void): (() => void) => {
  if (!Capacitor.isNativePlatform()) return () => undefined;
  const listener = App.addListener('resume', callback);
  return () => {
    void listener.then((handle) => handle.remove());
  };
};
