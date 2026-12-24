import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.adateo.slidebuilder',
  appName: 'Slide Builder',
  webDir: 'dist',
  android: {
    backgroundColor: '#bfe6ff',
    // always explicit: with the key missing Capacitor picks a default from the build type
    webContentsDebuggingEnabled: process.env.SLIDE_WEBVIEW_DEBUG === '1',
  },
  plugins: {
    SystemBars: { hidden: true },
  },
};

export default config;
