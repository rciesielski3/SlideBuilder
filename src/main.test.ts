import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackToExitOptions } from './platform/backButton';
import type { SoundPort } from './platform/audio';
import type { HapticKind, HapticsPort } from './platform/haptics';
import type { SyncOutcome } from './platform/purchases';
import type { Progress } from './core';
import { HINT_EVENT } from './render/scenes/RideScene';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';
import { pixelRatio } from './render/utils/density';

const mocks = vi.hoisted(() => ({
  createGame: vi.fn<(config: unknown) => void>(),
  emit: vi.fn<(...args: unknown[]) => void>(),
  handleBack: vi.fn<(key: string) => boolean>(),
  stop: vi.fn<(key: string) => void>(),
  start: vi.fn<(key: string) => void>(),

  lockLandscape: vi.fn<() => Promise<void>>(),
  registerBackToExit: vi.fn<(options: BackToExitOptions) => () => void>(),
  onAppResume: vi.fn<(callback: () => void) => () => void>(),
  sync: vi.fn<() => Promise<SyncOutcome>>(),
  loadStoredProgress: vi.fn<() => Promise<{ progress: Progress; status: string }>>(),
  save: vi.fn<(progress: Progress) => Promise<void>>(),
  load: vi.fn<() => Promise<{ locale?: 'pl' | 'en'; sound: boolean; vibration: boolean }>>(),
  saveSettings: vi.fn<(patch: object) => Promise<void>>(),
  saveLocale: vi.fn<(locale: string) => Promise<void>>(),
  loadUiFonts: vi.fn<(fonts: unknown) => Promise<void>>(),
  resizeCanvas: vi.fn<(width: number, height: number) => void>(),
  observe: vi.fn<(target: unknown) => void>(),
  activeScenes: vi.fn<() => unknown[]>(),
  onAppActiveChange: vi.fn<(callback: (active: boolean) => void) => () => void>(),
  initialAppActive: vi.fn<() => Promise<boolean>>(),
  createSoundPort: vi.fn<() => SoundPort>(),
  createNullSoundPort: vi.fn<() => SoundPort>(),
  setEnabled: vi.fn<(enabled: boolean) => void>(),
  createHapticsPort: vi.fn<() => HapticsPort>(),
  createNullHapticsPort: vi.fn<() => HapticsPort>(),
  fire: vi.fn<(kind: HapticKind) => void>(),
  setVibration: vi.fn<(enabled: boolean) => void>(),
  setActive: vi.fn<(active: boolean) => void>(),
  fail: vi.fn<(error: unknown) => void>(),
  disarm: vi.fn<() => void>(),
}));
const fakeFonts = { load: vi.fn(), ready: Promise.resolve() };
const host = { clientWidth: 862.857, clientHeight: 360 };
let resizeCallback: (() => void) | undefined;
const listeners = new Map<string, () => void>();
const canvas = { style: { visibility: 'hidden' } };

vi.mock('phaser', () => ({
  AUTO: 0,
  Scale: { NONE: 'none' },
  Scene: Object,
  Core: { Events: { POST_RENDER: 'postrender' } },
  Game: class {
    readonly canvas = canvas;
    readonly events = {
      emit: mocks.emit,
      on: (name: string, fn: () => void): void => void listeners.set(name, fn),
      off: (name: string): void => void listeners.delete(name),
    };
    readonly scale = { resize: mocks.resizeCanvas, width: 1989, height: 830 };
    readonly scene = {
      getScenes: mocks.activeScenes,
      getScene: (key: string): { handleBack: () => boolean } => ({
        handleBack: (): boolean => mocks.handleBack(key),
      }),
      stop: mocks.stop,
      start: mocks.start,
    };

    constructor(config: unknown) {
      mocks.createGame(config);
    }
  },
}));
vi.mock('./fonts.css', () => ({}));
vi.mock('./bootGuard', () => ({ fail: mocks.fail, disarm: mocks.disarm }));
vi.mock('./render/utils/fonts', () => ({ loadUiFonts: mocks.loadUiFonts }));
vi.mock('./platform/orientation', () => ({ lockLandscape: mocks.lockLandscape }));
vi.mock('./platform/backButton', () => ({ registerBackToExit: mocks.registerBackToExit }));
vi.mock('./platform/appResume', () => ({ onAppResume: mocks.onAppResume }));
vi.mock('./platform/appState', () => ({
  onAppActiveChange: mocks.onAppActiveChange,
  initialAppActive: mocks.initialAppActive,
}));
vi.mock('./platform/audio', () => ({
  createSoundPort: mocks.createSoundPort,
  createNullSoundPort: mocks.createNullSoundPort,
}));
vi.mock('./platform/haptics', () => ({
  createHapticsPort: mocks.createHapticsPort,
  createNullHapticsPort: mocks.createNullHapticsPort,
}));
vi.mock('./platform/purchases', () => ({
  createPurchases: (): object => ({ sync: mocks.sync, buy: vi.fn(), prices: vi.fn() }),
}));
vi.mock('./platform/progressStore', () => ({
  createProgressStore: (): object => ({ loadStoredProgress: mocks.loadStoredProgress, save: mocks.save }),
}));
vi.mock('./platform/settingsStore', () => ({
  createSettingsStore: (): object => ({ load: mocks.load, save: mocks.saveSettings, saveLocale: mocks.saveLocale }),
}));

const stored: Progress = {
  schemaVersion: 2,
  levels: { 'w1-l01': { stars: 3, bestScore: 280, attempts: 2 } },
  rewards: [],
  look: {},
  keyUnlocked: [],
  packs: [],
};

const backOptions = (): BackToExitOptions => {
  const options = mocks.registerBackToExit.mock.calls[0]?.[0];
  if (!options) throw new Error('back button adapter was not registered');
  return options;
};

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  resizeCallback = undefined;
  listeners.clear();
  canvas.style.visibility = 'hidden';
  Object.assign(host, { clientWidth: 862.857, clientHeight: 360 });
  vi.stubGlobal('document', {
    fonts: fakeFonts,
    getElementById: (id: string): unknown => (id === 'game' ? host : null),
  });
  vi.stubGlobal('navigator', { languages: ['pl-PL', 'en-US'] });
  vi.stubGlobal('window', { devicePixelRatio: 2.625, screen: { width: 914, height: 412 }, location: { search: '' } });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resizeCallback = callback;
      }
      observe = mocks.observe;
    },
  );
  const port = { play: vi.fn(), setEnabled: mocks.setEnabled, setActive: mocks.setActive } as unknown as SoundPort;
  mocks.initialAppActive.mockResolvedValue(true);
  mocks.createSoundPort.mockReturnValue(port);
  mocks.createNullSoundPort.mockReturnValue({ ...port, tag: 'null' } as unknown as SoundPort);
  const buzz = { fire: mocks.fire, setEnabled: mocks.setVibration } as HapticsPort;
  mocks.createHapticsPort.mockReturnValue(buzz);
  mocks.createNullHapticsPort.mockReturnValue({ ...buzz, fire: vi.fn() });
  mocks.loadUiFonts.mockResolvedValue();
  mocks.lockLandscape.mockResolvedValue();
  mocks.loadStoredProgress.mockResolvedValue({ progress: stored, status: 'ok' });
  mocks.save.mockResolvedValue();
  mocks.load.mockResolvedValue({ sound: true, vibration: true });
  mocks.saveSettings.mockResolvedValue();
  mocks.saveLocale.mockResolvedValue();
  mocks.sync.mockResolvedValue({ status: 'unavailable' });
  await import('./main');
  await vi.waitFor(() => {
    expect(mocks.registerBackToExit).toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// the phone's 2.625 is capped so the canvas holds at most 2 million pixels
const PHONE_RATIO = pixelRatio(2.625, { width: 914, height: 412 });

describe('app bootstrap', () => {
  it('loads the bundled fonts from the document before creating the game', () => {
    expect(mocks.loadUiFonts).toHaveBeenCalledWith(fakeFonts);
  });

  it('draws the canvas in device pixels and shows it at its dp size', () => {
    expect(mocks.createGame).toHaveBeenCalledWith(
      expect.objectContaining({
        parent: host,
        scale: { mode: 'none', width: 1989, height: 830, zoom: 1 / PHONE_RATIO },
      }),
    );
  });

  it('keeps the canvas matched to its host, in device pixels, when the host resizes', () => {
    expect(mocks.observe).toHaveBeenCalledWith(host);
    Object.assign(host, { clientWidth: 360, clientHeight: 862.857 });
    resizeCallback?.();
    expect(mocks.resizeCanvas).toHaveBeenCalledWith(830, 1989);
  });

  it('leaves the canvas buffer alone when the host size has not changed', () => {
    resizeCallback?.();
    expect(mocks.resizeCanvas).not.toHaveBeenCalled();
  });

  it('keeps the canvas hidden until a frame with a running scene has been drawn', () => {
    expect(mocks.createGame).toHaveBeenCalledWith(expect.objectContaining({ canvasStyle: 'visibility: hidden' }));
    mocks.activeScenes.mockReturnValue([]);
    listeners.get('postrender')?.();
    expect(canvas.style.visibility).toBe('hidden');
    expect(mocks.disarm).not.toHaveBeenCalled();
    mocks.activeScenes.mockReturnValue([{}]);
    listeners.get('postrender')?.();
    expect(canvas.style.visibility).toBe('');
    expect(listeners.has('postrender')).toBe(false);
    expect(mocks.disarm).toHaveBeenCalledTimes(1);
  });

  it('reports a failed boot to the guard', async () => {
    const failure = new Error('fonts unavailable');
    mocks.loadUiFonts.mockRejectedValue(failure);
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.fail).toHaveBeenCalledWith(failure);
    });
  });

  it('leaves Phaser audio off so only our engine opens an audio context', () => {
    expect(mocks.createGame).toHaveBeenCalledWith(expect.objectContaining({ audio: { noAudio: true } }));
  });

  it('paints the canvas with the theme background', () => {
    expect(mocks.createGame).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: PALETTE.sky }));
  });

  it('locks the orientation once', () => {
    expect(mocks.lockLandscape).toHaveBeenCalledTimes(1);
  });

  it('registers back-to-exit once with a two second window and a monotonic clock', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1234);
    expect(mocks.registerBackToExit).toHaveBeenCalledTimes(1);
    expect(backOptions().windowMs).toBe(2000);
    expect(backOptions().now()).toBe(1234);
  });

  it('shows the exit hint for exactly as long as a second press can exit', () => {
    backOptions().onHint();
    expect(mocks.emit).toHaveBeenCalledWith(HINT_EVENT, STRINGS.exitHint, backOptions().windowMs);
  });

  it('shows the exit hint in English when the system language is not Polish', async () => {
    vi.stubGlobal('navigator', { languages: ['en-GB'] });
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.registerBackToExit).toHaveBeenCalledTimes(2);
    });
    mocks.registerBackToExit.mock.calls[1]?.[0].onHint();
    expect(mocks.emit).toHaveBeenCalledWith(HINT_EVENT, 'Press back again to exit', 2000);
  });

  it('lets the menu scene consume the back press first while the menu is on screen', () => {
    mocks.handleBack.mockReturnValue(true);
    expect(backOptions().onBack()).toBe(true);
    expect(mocks.handleBack).toHaveBeenCalledWith('menu');
  });

  it('opens on a menu scene, then a ride scene that saves through the store', async () => {
    const { RideScene: ride } = await import('./render/scenes/RideScene');
    const { MenuScene: menu } = await import('./render/scenes/MenuScene');
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: unknown[] }];
    expect(config.scene).toHaveLength(2);
    const [first, second] = config.scene;
    expect(first).toBeInstanceOf(menu);
    expect(second).toBeInstanceOf(ride);
    const deps = (second as { deps: { progress: Progress; save: (p: Progress) => Promise<void> } }).deps;
    expect(deps.progress).toBe(stored);
    await deps.save(stored);
    expect(mocks.save).toHaveBeenCalledWith(stored);
  });
});

interface Wired {
  readonly nav: {
    state: () => { screen: string };
    scene: () => string;
    progress: () => Progress;
    audio: () => { sound: boolean; vibration: boolean } | undefined;
    dispatch: (event: {
      type: string;
      worldId?: string;
      index?: number;
      locale?: string;
      page?: number;
      setting?: string;
    }) => boolean;
  };
  readonly ride: {
    launch: () => { ref: unknown; progress: Progress } | undefined;
    onExitLevel: () => void;
    onNextWorld: () => void;
    onOpenWorld: (worldId: string) => void;
    save: (progress: Progress) => Promise<void>;
  };
}

const wired = (): Wired => {
  const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: object }[] }];
  const [menu, ride] = config.scene;
  return { nav: (menu?.deps as { nav: Wired['nav'] }).nav, ride: ride?.deps as Wired['ride'] };
};

const startFirstLevel = (nav: Wired['nav']): void => {
  nav.dispatch({ type: 'play' });
  nav.dispatch({ type: 'world', worldId: 'w1' });
  nav.dispatch({ type: 'level', index: 0 });
};

describe('app navigation wiring', () => {
  it('starts on home with the stored progress', () => {
    const { nav } = wired();
    expect(nav.state().screen).toBe('home');
    expect(nav.progress()).toBe(stored);
  });

  it('swaps the menu and ride scenes when a level starts and when it is left', () => {
    const { nav, ride } = wired();
    startFirstLevel(nav);
    expect(mocks.stop).toHaveBeenLastCalledWith('menu');
    expect(mocks.start).toHaveBeenLastCalledWith('ride');
    ride.onExitLevel();
    expect(mocks.stop).toHaveBeenLastCalledWith('ride');
    expect(mocks.start).toHaveBeenLastCalledWith('menu');
    expect(nav.state()).toEqual({ screen: 'levelSelect', worldId: 'w1' });
  });

  it('opens the world map from the ride scene when the next world is locked', () => {
    const { nav, ride } = wired();
    startFirstLevel(nav);
    ride.onNextWorld();
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 0 });
  });

  it('opens the world a result unlocked from the ride scene, by the progress saved just before', async () => {
    const { nav, ride } = wired();
    startFirstLevel(nav);
    const { WORLDS } = await import('./content/worlds');
    const levels = Object.fromEntries(
      WORLDS.slice(0, 2)
        .flatMap((world) => world.levels)
        .map((level) => [level.id, { stars: 3 as const, bestScore: 1, attempts: 1 }]),
    );
    // the ride scene does not wait for the store before the player can press Go
    void ride.save({ ...stored, levels });
    ride.onOpenWorld('w3');
    expect(nav.state()).toEqual({ screen: 'levelSelect', worldId: 'w3' });
    expect(mocks.start).toHaveBeenLastCalledWith('menu');
  });

  it('can turn to the second page of the world map, which holds the new-world card', () => {
    const { nav } = wired();
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'mapPage', page: 1 });
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 1 });
  });

  it('hands Android back to the ride scene while a level is open and to the menu otherwise', () => {
    const { nav } = wired();
    startFirstLevel(nav);
    backOptions().onBack();
    expect(mocks.handleBack).toHaveBeenLastCalledWith('ride');
  });

  it('offers the ride scene the level the menu picked, with the saved progress', () => {
    const { nav, ride } = wired();
    expect(ride.launch()).toBeUndefined();
    startFirstLevel(nav);
    expect(ride.launch()).toEqual({ ref: { worldId: 'w1', levelIndex: 0 }, progress: stored });
  });

  it('gives the menu the progress the ride scene just saved', async () => {
    const { nav, ride } = wired();
    const next: Progress = {
      ...stored,
      levels: { ...stored.levels, 'w1-l02': { stars: 1, bestScore: 5, attempts: 1 } },
    };
    await ride.save(next);
    expect(nav.progress()).toBe(next);
    expect(mocks.save).toHaveBeenCalledWith(next);
  });

  it('reads progress saved by the previous build: level 1 at three stars opens level 2', () => {
    const { nav } = wired();
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'w1' });
    expect(nav.dispatch({ type: 'level', index: 1 })).toBe(true);
    expect(nav.state()).toMatchObject({ screen: 'level', ref: { levelIndex: 1 } });
  });
});

describe('settings wiring', () => {
  it('starts in the stored language instead of the system one', async () => {
    mocks.load.mockResolvedValue({ locale: 'en', sound: true, vibration: true });
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.registerBackToExit).toHaveBeenCalledTimes(2);
    });
    const { getLocale } = await import('./render/locale');
    expect(getLocale()).toBe('en');
    expect(mocks.saveLocale).not.toHaveBeenCalled();
  });

  it('switches the language at once and saves it', async () => {
    const { getLocale } = await import('./render/locale');
    const { nav } = wired();
    nav.dispatch({ type: 'settings' });
    expect(getLocale()).toBe('pl');
    nav.dispatch({ type: 'language', locale: 'en' });
    expect(getLocale()).toBe('en');
    expect(mocks.saveLocale.mock.calls).toEqual([['en']]);
  });

  it('starts with the switches the store holds and saves a flip', async () => {
    mocks.load.mockResolvedValue({ sound: false, vibration: true });
    vi.resetModules();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    const { nav } = wired();
    expect(nav.audio()).toEqual({ sound: false, vibration: true });
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'toggle', setting: 'vibration' });
    expect(nav.audio()).toEqual({ sound: false, vibration: false });
    expect(mocks.saveSettings.mock.calls).toEqual([[{ vibration: false }]]);
  });

  it('turns the sound engine on or off from the stored setting at boot', async () => {
    expect(mocks.setEnabled).toHaveBeenLastCalledWith(true);
    mocks.load.mockResolvedValue({ sound: false, vibration: true });
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.setEnabled).toHaveBeenLastCalledWith(false);
    });
  });

  it('switches the sound engine when the sound switch flips, and only then', () => {
    const { nav } = wired();
    mocks.setEnabled.mockClear();
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'toggle', setting: 'vibration' });
    expect(mocks.setEnabled).not.toHaveBeenCalled();
    nav.dispatch({ type: 'toggle', setting: 'sound' });
    expect(mocks.setEnabled.mock.calls).toEqual([[false]]);
    expect(mocks.saveSettings).toHaveBeenLastCalledWith({ sound: false });
  });

  it('tells the sound engine when the app goes to the background and comes back', () => {
    expect(mocks.onAppActiveChange).toHaveBeenCalledTimes(1);
    mocks.onAppActiveChange.mock.calls[0]?.[0](false);
    expect(mocks.setActive).toHaveBeenLastCalledWith(false);
  });

  it('starts the sound engine inactive when the app boots in the background', async () => {
    mocks.initialAppActive.mockResolvedValue(false);
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.setActive).toHaveBeenLastCalledWith(false);
    });
  });

  it('ignores the boot state once the app has already reported a change', async () => {
    let resolveInitial: (active: boolean) => void = () => undefined;
    mocks.initialAppActive.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveInitial = resolve;
      }),
    );
    vi.resetModules();
    mocks.onAppActiveChange.mockClear();
    mocks.setActive.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.onAppActiveChange).toHaveBeenCalled();
    });
    mocks.onAppActiveChange.mock.calls[0]?.[0](true);
    resolveInitial(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.setActive.mock.calls).toEqual([[true]]);
  });

  it('keeps an e2e build silent unless the page asks for audio', async () => {
    vi.stubEnv('MODE', 'e2e');
    vi.resetModules();
    mocks.createSoundPort.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createNullSoundPort).toHaveBeenCalled();
    });
    expect(mocks.createSoundPort).not.toHaveBeenCalled();
    vi.stubGlobal('window', {
      devicePixelRatio: 2,
      screen: { width: 914, height: 412 },
      location: { search: '?audio=1' },
    });
    vi.resetModules();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createSoundPort).toHaveBeenCalledTimes(1);
    });
    vi.unstubAllEnvs();
  });

  it('never creates the sound engine in a production build, for any address', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('MODE', 'production');
    vi.resetModules();
    mocks.createSoundPort.mockClear();
    mocks.createNullSoundPort.mockClear();
    mocks.createGame.mockClear();
    vi.stubGlobal('window', {
      devicePixelRatio: 2,
      screen: { width: 914, height: 412 },
      location: { search: '?audio=1' },
    });
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    vi.unstubAllEnvs();
    expect(mocks.createNullSoundPort).toHaveBeenCalledTimes(1);
    expect(mocks.createSoundPort).not.toHaveBeenCalled();
  });

  it('plays sound and shows the switches in a production build made with VITE_AUDIO=1', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_AUDIO', '1');
    vi.resetModules();
    mocks.createSoundPort.mockClear();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    vi.unstubAllEnvs();
    expect(mocks.createSoundPort).toHaveBeenCalledTimes(1);
    expect(wired().nav.audio()).toEqual({ sound: true, vibration: true });
  });

  it('hides the switches in a production build', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('MODE', 'production');
    vi.resetModules();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    vi.unstubAllEnvs();
    expect(wired().nav.audio()).toBeUndefined();
  });

  it('gives the menu and the ride scene the sound port to play on', () => {
    const { play } = mocks.createSoundPort() as unknown as { play: ReturnType<typeof vi.fn> };
    wired().nav.dispatch({ type: 'play' });
    expect(play.mock.calls).toEqual([['tap']]);
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: { play?: (event: string) => void } }[] }];
    config.scene[1]?.deps.play?.('start');
    expect(play.mock.calls).toEqual([['tap'], ['start']]);
  });

  it('plays the sound and fires the vibration of the same event from one callback', () => {
    const { play } = mocks.createSoundPort() as unknown as { play: ReturnType<typeof vi.fn> };
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: { play?: (event: string) => void } }[] }];
    const ridePlay = config.scene[1]?.deps.play;
    ridePlay?.('feet');
    ridePlay?.('star1');
    ridePlay?.('reward');
    ridePlay?.('tap');
    expect(play.mock.calls).toEqual([['feet'], ['star1'], ['reward'], ['tap']]);
    expect(mocks.fire.mock.calls).toEqual([['medium'], ['light'], ['success']]);
  });

  it('starts vibration from the stored setting and follows the vibration switch only', () => {
    expect(mocks.setVibration).toHaveBeenLastCalledWith(true);
    const { nav } = wired();
    mocks.setVibration.mockClear();
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'toggle', setting: 'sound' });
    expect(mocks.setVibration).not.toHaveBeenCalled();
    nav.dispatch({ type: 'toggle', setting: 'vibration' });
    expect(mocks.setVibration.mock.calls).toEqual([[false]]);
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: { play?: (event: string) => void } }[] }];
    config.scene[1]?.deps.play?.('feet');
    expect(mocks.createSoundPort().play).toHaveBeenCalledWith('feet');
  });

  it('keeps vibrating when the sound is off', async () => {
    mocks.load.mockResolvedValue({ sound: false, vibration: true });
    vi.resetModules();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    const { play } = mocks.createSoundPort() as unknown as { play: ReturnType<typeof vi.fn> };
    play.mockClear();
    mocks.fire.mockClear();
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: { play?: (event: string) => void } }[] }];
    config.scene[1]?.deps.play?.('fall');
    expect(mocks.setEnabled).toHaveBeenLastCalledWith(false);
    expect(mocks.setVibration).toHaveBeenLastCalledWith(true);
    expect(mocks.fire.mock.calls).toEqual([['medium']]);
    expect(play).toHaveBeenCalledWith('fall');
  });

  it('never creates the vibration plugin in a production build, and in an e2e build by default', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('MODE', 'production');
    vi.resetModules();
    mocks.createHapticsPort.mockClear();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    expect(mocks.createHapticsPort).not.toHaveBeenCalled();
    expect(mocks.createNullHapticsPort).toHaveBeenCalled();
    vi.stubEnv('VITE_AUDIO', '1');
    vi.resetModules();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    expect(mocks.createHapticsPort).toHaveBeenCalledTimes(1);
    vi.stubEnv('VITE_AUDIO', '');
    vi.stubEnv('MODE', 'e2e');
    vi.resetModules();
    mocks.createHapticsPort.mockClear();
    mocks.createGame.mockClear();
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalled();
    });
    vi.unstubAllEnvs();
    expect(mocks.createHapticsPort).not.toHaveBeenCalled();
  });

  it('saves the cleared progress after a confirmed reset', () => {
    const { nav } = wired();
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'askReset' });
    expect(mocks.save).not.toHaveBeenCalled();
    nav.dispatch({ type: 'reset' });
    expect(mocks.save.mock.calls).toEqual([[{ ...stored, levels: {} }]]);
  });

  it('gives the menu the version from package.json', async () => {
    const { default: pkg } = await import('../package.json');
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: { deps: { version?: string } }[] }];
    expect(config.scene[0]?.deps.version).toBe(pkg.version);
  });
});

describe('purchase wiring', () => {
  it('syncs with Google Play once at start without waiting for the answer', () => {
    expect(mocks.sync).toHaveBeenCalledTimes(1);
  });

  it('syncs again every time the app returns to the foreground', () => {
    const [resume] = mocks.onAppResume.mock.calls[0] ?? [];
    resume?.();
    resume?.();
    expect(mocks.sync).toHaveBeenCalledTimes(3);
  });

  it('keeps a pack found by a sync during a ride when the ride saves its own snapshot', async () => {
    const { nav, ride } = wired();
    startFirstLevel(nav);
    const [resume] = mocks.onAppResume.mock.calls[0] ?? [];
    mocks.sync.mockResolvedValue({ status: 'synced', packs: ['keys_1'] });
    resume?.();
    await vi.waitFor(() => {
      expect(nav.progress().packs).toEqual(['keys_1']);
    });
    const launched = ride.launch()?.progress;
    expect(launched).toBeDefined();
    const next: Progress = {
      ...stored,
      levels: { ...stored.levels, 'w1-l02': { stars: 1, bestScore: 5, attempts: 1 } },
    };
    await ride.save(next);
    expect(nav.progress()).toMatchObject({ packs: ['keys_1'], levels: next.levels });
    expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ packs: ['keys_1'], levels: next.levels }));
  });
});
