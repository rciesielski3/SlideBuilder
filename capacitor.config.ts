import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.adateo.slidebuilder',
  appName: 'Slide Builder',
  webDir: 'dist',
  android: {
    // always explicit: with the key missing Capacitor picks a default from the build type
    webContentsDebuggingEnabled: process.env.SLIDE_WEBVIEW_DEBUG === '1',
  },
  plugins: {
    SplashScreen: { launchFadeOutDuration: 200 },
    SystemBars: { hidden: true },
  },
};

export default config;
