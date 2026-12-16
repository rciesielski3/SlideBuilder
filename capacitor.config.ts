import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.adateo.slidebuilder',
  appName: 'Slide Builder',
  webDir: 'dist',
  android: {
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: { launchFadeOutDuration: 200 },
    SystemBars: { hidden: true },
  },
};

export default config;
