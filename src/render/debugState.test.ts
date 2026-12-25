import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Purchases } from '../platform/purchases';

const planted = {} as Purchases;

const loadWith = async (mode: string, dev: boolean): Promise<typeof import('./debugState')> => {
  vi.stubEnv('MODE', mode);
  vi.stubEnv('DEV', dev);
  vi.resetModules();
  return import('./debugState');
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('debugPurchases', () => {
  it('hands over a planted fake in development and in the e2e build', async () => {
    vi.stubGlobal('window', { slideBuilderPurchases: planted });
    expect((await loadWith('development', true)).debugPurchases()).toBe(planted);
    expect((await loadWith('e2e', false)).debugPurchases()).toBe(planted);
  });

  it('ignores a planted fake in a production build', async () => {
    vi.stubGlobal('window', { slideBuilderPurchases: planted });
    expect((await loadWith('production', false)).debugPurchases()).toBeUndefined();
  });
});
