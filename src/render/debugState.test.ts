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

  it('is off in a production build, on in dev and e2e, and on in a production build made with VITE_AUDIO=1', async () => {
    expect((await loadWith('production', false)).audioEnabled()).toBe(false);
    expect((await loadWith('development', true)).audioEnabled()).toBe(true);
    expect((await loadWith('e2e', false)).audioEnabled()).toBe(true);
    vi.stubEnv('VITE_AUDIO', '1');
    expect((await loadWith('production', false)).audioEnabled()).toBe(true);
    vi.stubEnv('VITE_AUDIO', '0');
    expect((await loadWith('production', false)).audioEnabled()).toBe(false);
  });

  it('never creates the engine in a production build, whatever the address says', async () => {
    const create = vi.fn(nullPort);
    const prod = await loadWith('production', false);
    expect(prod.chooseSoundPort('', create).status().state).toBe('off');
    expect(prod.chooseSoundPort('?audio=1', create).status().state).toBe('off');
    expect(create).not.toHaveBeenCalled();
  });

  it('creates the engine in a production build made with VITE_AUDIO=1 and in development', async () => {
    const create = vi.fn(nullPort);
    vi.stubEnv('VITE_AUDIO', '1');
    (await loadWith('production', false)).chooseSoundPort('', create);
    expect(create).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
    (await loadWith('development', true)).chooseSoundPort('', create);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('keeps the e2e build silent unless the page asks for the engine', async () => {
    const create = vi.fn(nullPort);
    const e2e = await loadWith('e2e', false);
    e2e.chooseSoundPort('', create);
    expect(create).not.toHaveBeenCalled();
    e2e.chooseSoundPort('?audio=1', create);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('logs requested sounds in dev and e2e builds only, newest last and bounded', async () => {
    const port = { ...nullPort(), play: vi.fn() };
    const page: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', page);
    const e2e = await loadWith('e2e', false);
    const logged = e2e.withPlayLog(port);
    e2e.publishAudio(port);
    logged.play('place');
    logged.play('start');
    expect(page.slideBuilderAudio?.played()).toEqual(['place', 'start']);
    expect(port.play).toHaveBeenCalledWith('start');
    for (let i = 0; i < 150; i += 1) logged.play('tap');
    expect(page.slideBuilderAudio?.played()).toHaveLength(100);
    expect((await loadWith('production', false)).withPlayLog(port)).toBe(port);
  });
});

describe('ride noise log', () => {
  const nullPort = (): SoundPort => createNullSoundPort();

  it('tells the page whether the game has the ride noise running, in dev and e2e builds only', async () => {
    const port = { ...nullPort(), startRide: vi.fn(), stopRide: vi.fn(), setRideSpeed: vi.fn() };
    const page: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', page);
    const e2e = await loadWith('e2e', false);
    const loop = e2e.withRideLog(port);
    e2e.publishAudio(port);
    expect(page.slideBuilderAudio?.rideRunning()).toBe(false);
    loop.startRide();
    loop.setRideSpeed(0.4);
    expect(page.slideBuilderAudio?.rideRunning()).toBe(true);
    loop.stopRide();
    expect(page.slideBuilderAudio?.rideRunning()).toBe(false);
    expect([port.startRide, port.setRideSpeed, port.stopRide].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    expect((await loadWith('production', false)).withRideLog(port)).toBe(port);
  });
});

describe('audio debugging', () => {
  const fakePort = (): SoundPort => ({
    play: vi.fn(),
    startRide: vi.fn(),
    setRideSpeed: vi.fn(),
    stopRide: vi.fn(),
    setEnabled: vi.fn(),
    setActive: vi.fn(),
    status: () => ({ state: 'running', loaded: 15, failed: 0, enabled: true, active: true }),
  });

  it('plays real sound in every build but e2e, and in e2e only when the page asks', async () => {
    expect((await loadWith('production', false)).realAudio('')).toBe(true);
    expect((await loadWith('development', true)).realAudio('')).toBe(true);
    const e2e = await loadWith('e2e', false);
    expect(e2e.realAudio('')).toBe(false);
    expect(e2e.realAudio('?audio=1')).toBe(true);
    expect(e2e.realAudio('?audio=0')).toBe(false);
  });

  it('exposes the engine to the page in dev and e2e builds only', async () => {
    const port = fakePort();
    const dev: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', dev);
    (await loadWith('e2e', false)).publishAudio(port);
    dev.slideBuilderAudio?.playSound('tap');
    dev.slideBuilderAudio?.startRide();
    dev.slideBuilderAudio?.setRideSpeed(0.5);
    dev.slideBuilderAudio?.stopRide();
    expect(dev.slideBuilderAudio?.status().loaded).toBe(15);
    expect(port.play).toHaveBeenCalledWith('tap');
    expect(port.startRide).toHaveBeenCalledTimes(1);
    expect(port.setRideSpeed).toHaveBeenCalledWith(0.5);
    expect(port.stopRide).toHaveBeenCalledTimes(1);

    const prod: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', prod);
    (await loadWith('production', false)).publishAudio(port);
    expect(prod.slideBuilderAudio).toBeUndefined();
  });

  it('ignores a sound name that is not an event', async () => {
    const port = fakePort();
    const page: { slideBuilderAudio?: AudioDebug } = {};
    vi.stubGlobal('window', page);
    (await loadWith('e2e', false)).publishAudio(port);
    page.slideBuilderAudio?.playSound('tap-b');
    expect(port.play).not.toHaveBeenCalled();
  });
});

describe('vibration debugging', () => {
  const port = (): HapticsPort => ({
    fire: vi.fn<HapticsPort['fire']>(),
    setEnabled: vi.fn<HapticsPort['setEnabled']>(),
  });

  it('uses the plugin port only when audio is on and the build is not e2e', async () => {
    const create = vi.fn(port);
    (await loadWith('production', false)).chooseHapticsPort(create);
    (await loadWith('e2e', false)).chooseHapticsPort(create);
    expect(create).not.toHaveBeenCalled();
    (await loadWith('development', true)).chooseHapticsPort(create);
    vi.stubEnv('VITE_AUDIO', '1');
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
