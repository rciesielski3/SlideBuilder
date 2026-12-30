import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SkinCatalogue } from '../content/skins';
import { createNullSoundPort, type SoundPort } from '../platform/audio';
import type { HapticsPort } from '../platform/haptics';
import type { Purchases } from '../platform/purchases';
import type { AudioDebug } from './debugState';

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

describe('debugCatalogue', () => {
  const catalogue: SkinCatalogue = { skins: [], hairColours: [] };

  it('hands over a planted catalogue in development and in the e2e build', async () => {
    vi.stubGlobal('window', { slideBuilderCatalogue: catalogue });
    expect((await loadWith('development', true)).debugCatalogue()).toBe(catalogue);
    expect((await loadWith('e2e', false)).debugCatalogue()).toBe(catalogue);
  });

  it('ignores a planted catalogue in a production build', async () => {
    vi.stubGlobal('window', { slideBuilderCatalogue: catalogue });
    expect((await loadWith('production', false)).debugCatalogue()).toBeUndefined();
  });
});

describe('audio switch of the build', () => {
  const nullPort = (): SoundPort => ({ ...createNullSoundPort() });

  it('creates the engine in a production build and in development, whatever the address says', async () => {
    const create = vi.fn(nullPort);
    const prod = await loadWith('production', false);
    prod.chooseSoundPort('', create);
    prod.chooseSoundPort('?audio=0', create);
    expect(create).toHaveBeenCalledTimes(2);
    (await loadWith('development', true)).chooseSoundPort('', create);
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('keeps the engine out of an e2e build unless the address asks for it', async () => {
    const create = vi.fn(nullPort);
    const e2e = await loadWith('e2e', false);
    expect(e2e.chooseSoundPort('', create).status().state).toBe('off');
    expect(create).not.toHaveBeenCalled();
    e2e.chooseSoundPort('?audio=1', create);
    expect(create).toHaveBeenCalledTimes(1);
  });

  const port = (): HapticsPort => ({
    fire: vi.fn<HapticsPort['fire']>(),
    setEnabled: vi.fn<HapticsPort['setEnabled']>(),
  });

  it('uses the plugin port in every build except an e2e one', async () => {
    const create = vi.fn(port);
    (await loadWith('e2e', false)).chooseHapticsPort(create);
    expect(create).not.toHaveBeenCalled();
    (await loadWith('development', true)).chooseHapticsPort(create);
    (await loadWith('production', false)).chooseHapticsPort(create);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('logs the vibrations the switch lets through, bounded, and publishes them with the combined play', async () => {
    const page: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', page);
    const debug = await loadWith('e2e', false);
    const inner = port();
    const buzz = debug.withHapticLog(inner);
    const sounds = createNullSoundPort();
    debug.publishAudio(sounds, (event) => {
      if (event === 'feet') buzz.fire('medium');
    });
    page.slideBuilderAudio?.playSound('feet');
    buzz.setEnabled(false);
    page.slideBuilderAudio?.playSound('feet');
    expect(page.slideBuilderAudio?.vibrated()).toEqual(['medium']);
    expect(inner.fire).toHaveBeenCalledTimes(2);
    expect(inner.setEnabled).toHaveBeenCalledWith(false);
    buzz.setEnabled(true);
    for (let i = 0; i < 150; i += 1) buzz.fire('light');
    expect(page.slideBuilderAudio?.vibrated()).toHaveLength(100);
  });

  it('passes the port through in a production build', async () => {
    const inner = port();
    expect((await loadWith('production', false)).withHapticLog(inner)).toBe(inner);
  });
});
