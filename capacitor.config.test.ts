import { afterEach, describe, expect, it, vi } from 'vitest';
import { PALETTE } from './src/render/theme';

const webContentsDebugging = async (value: string | undefined): Promise<boolean | undefined> => {
  vi.stubEnv('SLIDE_WEBVIEW_DEBUG', value);
  vi.resetModules();
  const { default: config } = await import('./capacitor.config');
  return config.android?.webContentsDebuggingEnabled;
};

describe('capacitor config', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([undefined, '', '0', 'true'])('keeps WebView debugging off when SLIDE_WEBVIEW_DEBUG is %j', async (value) => {
    expect(await webContentsDebugging(value)).toBe(false);
  });

  it('turns WebView debugging on when SLIDE_WEBVIEW_DEBUG is 1', async () => {
    expect(await webContentsDebugging('1')).toBe(true);
  });

  it('paints the WebView in the sky colour so no white frame shows before the game', async () => {
    const { default: config } = await import('./capacitor.config');
    expect(config.android?.backgroundColor).toBe(`#${PALETTE.sky.toString(16).padStart(6, '0')}`);
  });
});
