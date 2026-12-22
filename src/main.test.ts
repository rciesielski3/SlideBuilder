import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackToExitOptions } from './platform/backButton';
import type { Progress } from './core';
import { HINT_EVENT } from './render/scenes/RideScene';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';

const mocks = vi.hoisted(() => ({
  createGame: vi.fn<(config: unknown) => void>(),
  emit: vi.fn<(...args: unknown[]) => void>(),
  handleBack: vi.fn<(key: string) => boolean>(),
  stop: vi.fn<(key: string) => void>(),
  start: vi.fn<(key: string) => void>(),

  lockLandscape: vi.fn<() => Promise<void>>(),
  registerBackToExit: vi.fn<(options: BackToExitOptions) => () => void>(),
  loadStoredProgress: vi.fn<() => Promise<{ progress: Progress; status: string }>>(),
  save: vi.fn<(progress: Progress) => Promise<void>>(),
  loadUiFonts: vi.fn<(fonts: unknown) => Promise<void>>(),
}));
const fakeFonts = { load: vi.fn(), ready: Promise.resolve() };

vi.mock('phaser', () => ({
  AUTO: 0,
  Scale: { RESIZE: 'resize', CENTER_BOTH: 'center-both' },
  Scene: Object,
  Game: class {
    readonly events = { emit: mocks.emit };
    readonly scene = {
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
vi.mock('./render/utils/fonts', () => ({ loadUiFonts: mocks.loadUiFonts }));
vi.mock('./platform/orientation', () => ({ lockLandscape: mocks.lockLandscape }));
vi.mock('./platform/backButton', () => ({ registerBackToExit: mocks.registerBackToExit }));
vi.mock('./platform/progressStore', () => ({
  createProgressStore: (): object => ({ loadStoredProgress: mocks.loadStoredProgress, save: mocks.save }),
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
  vi.stubGlobal('document', { fonts: fakeFonts });
  mocks.loadUiFonts.mockResolvedValue();
  mocks.lockLandscape.mockResolvedValue();
  mocks.loadStoredProgress.mockResolvedValue({ progress: stored, status: 'ok' });
  mocks.save.mockResolvedValue();
  await import('./main');
  await vi.waitFor(() => {
    expect(mocks.registerBackToExit).toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('app bootstrap', () => {
  it('loads the bundled fonts from the document before creating the game', () => {
    expect(mocks.loadUiFonts).toHaveBeenCalledWith(fakeFonts);
  });

  it('resizes the game with the screen so any aspect ratio is filled', () => {
    expect(mocks.createGame).toHaveBeenCalledWith(
      expect.objectContaining({ scale: { mode: 'resize', autoCenter: 'center-both' } }),
    );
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
    dispatch: (event: { type: string; worldId?: string; index?: number }) => boolean;
  };
  readonly ride: {
    launch: () => { ref: unknown; progress: Progress } | undefined;
    onExitLevel: () => void;
    onNextWorld: () => void;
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
    expect(nav.state()).toEqual({ screen: 'worldMap' });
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
