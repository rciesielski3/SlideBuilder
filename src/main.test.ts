import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackToExitOptions } from './platform/backButton';
import type { Progress } from './core';
import { HINT_EVENT } from './render/scenes/RideScene';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';

const mocks = vi.hoisted(() => ({
  createGame: vi.fn<(config: unknown) => void>(),
  emit: vi.fn<(...args: unknown[]) => void>(),
  handleBack: vi.fn<() => boolean>(),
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
    readonly scene = { getScene: (): { handleBack: () => boolean } => ({ handleBack: mocks.handleBack }) };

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
  schemaVersion: 1,
  levels: { 'w1-l01': { stars: 3, bestScore: 280, attempts: 2 } },
  rewards: [],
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

  it('lets the ride scene consume the back press first', () => {
    mocks.handleBack.mockReturnValue(true);
    expect(backOptions().onBack()).toBe(true);
    expect(mocks.handleBack).toHaveBeenCalledTimes(1);
  });

  it('boots one ride scene that starts where the stored progress left off and saves through the store', async () => {
    const scenes = await import('./render/scenes/RideScene');
    const [config] = mocks.createGame.mock.calls[0] as [{ scene: unknown[] }];
    expect(config.scene).toHaveLength(1);
    const [scene] = config.scene;
    expect(scene).toBeInstanceOf(scenes.RideScene);
    const deps = (scene as { deps: { progress: Progress; save: (p: Progress) => Promise<void> } }).deps;
    expect(deps.progress).toBe(stored);
    await deps.save(stored);
    expect(mocks.save).toHaveBeenCalledWith(stored);
  });
});

describe('app bootstrap while fonts load', () => {
  it('creates no game until the fonts are ready', async () => {
    let release: () => void = () => undefined;
    vi.resetAllMocks();
    vi.resetModules();
    mocks.lockLandscape.mockResolvedValue();
    mocks.loadStoredProgress.mockResolvedValue({ progress: stored, status: 'ok' });
    mocks.loadUiFonts.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    await import('./main');
    await vi.waitFor(() => {
      expect(mocks.loadUiFonts).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(mocks.createGame).not.toHaveBeenCalled();
    release();
    await vi.waitFor(() => {
      expect(mocks.createGame).toHaveBeenCalledTimes(1);
    });
  });
});
