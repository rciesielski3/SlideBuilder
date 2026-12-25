import { describe, expect, it, vi, type Mock } from 'vitest';
import { EXTERNAL_LINKS, openExternal, type LinkEnv } from './externalLinks';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: (): boolean => false } }));

interface SpiedEnv extends LinkEnv {
  readonly assign: Mock<(url: string) => void>;
  readonly open: Mock<(url: string) => void>;
}

const env = (native: boolean): SpiedEnv => ({ native, assign: vi.fn(), open: vi.fn() });

describe('external links', () => {
  it('knows exactly two addresses, both on https', () => {
    expect(Object.keys(EXTERNAL_LINKS)).toEqual(['contact', 'privacy']);
    expect(EXTERNAL_LINKS.contact.url).toBe('https://rciesielski.dev/contact?app=slide-builder');
    expect(EXTERNAL_LINKS.privacy.url).toBe('https://rciesielski.dev/privacy-policy/');
  });

  it.each(['contact', 'privacy'] as const)('writes the %s address without the scheme for people to read', (link) => {
    expect(EXTERNAL_LINKS[link].url).toContain(`//${EXTERNAL_LINKS[link].label}`);
  });

  it('hands the address to the WebView navigation on the phone, where the bridge opens it outside', () => {
    const native = env(true);
    openExternal('contact', native);
    expect(native.assign).toHaveBeenCalledExactlyOnceWith('https://rciesielski.dev/contact?app=slide-builder');
    expect(native.open).not.toHaveBeenCalled();
  });

  it('opens a new tab in a browser, so the game stays where it is', () => {
    const web = env(false);
    openExternal('privacy', web);
    expect(web.open).toHaveBeenCalledExactlyOnceWith('https://rciesielski.dev/privacy-policy/');
    expect(web.assign).not.toHaveBeenCalled();
  });
});
