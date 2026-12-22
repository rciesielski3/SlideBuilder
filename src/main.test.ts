import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackToExitOptions } from './platform/backButton';
import { HINT_EVENT } from './render/scenes/RideScene';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';

const mocks = vi.hoisted(() => ({
  createGame: vi.fn<(config: unknown) => void>(),
  emit: vi.fn<(...args: unknown[]) => void>(),
  handleBack: vi.fn<() => boolean>(),
  lockLandscape: vi.fn<() => Promise<void>>(),
  registerBackToExit: vi.fn<(options: BackToExitOptions) => () => void>(),
}));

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
vi.mock('./platform/orientation', () => ({ lockLandscape: mocks.lockLandscape }));
vi.mock('./platform/backButton', () => ({ registerBackToExit: mocks.registerBackToExit }));

const backOptions = (): BackToExitOptions => {
  const options = mocks.registerBackToExit.mock.calls[0]?.[0];
  if (!options) throw new Error('back button adapter was not registered');
  return options;
};

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  mocks.lockLandscape.mockResolvedValue();
  await import('./main');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('app bootstrap', () => {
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

  it('boots the ride scene', async () => {
    const scenes = await import('./render/scenes/RideScene');
    expect(mocks.createGame).toHaveBeenCalledWith(expect.objectContaining({ scene: [scenes.RideScene] }));
  });
});
