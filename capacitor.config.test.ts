import { afterEach, describe, expect, it, vi } from 'vitest';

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
});
