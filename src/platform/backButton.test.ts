import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBackToExit } from './backButton';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn<() => boolean>(),
  addListener: vi.fn<(event: string, listener: () => void) => Promise<{ remove: () => Promise<void> }>>(),
  exitApp: vi.fn<() => Promise<void>>(),
  remove: vi.fn<() => Promise<void>>(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener, exitApp: mocks.exitApp } }));

const WINDOW_MS = 2000;

const setup = (
  handled = false,
): { onHint: () => void; press: () => void; advance: (ms: number) => void; cleanup: () => void } => {
  let time = 0;
  const onHint = vi.fn<() => void>();
  const cleanup = registerBackToExit({ onHint, onBack: () => handled, now: () => time, windowMs: WINDOW_MS });
  return {
    onHint,
    cleanup,
    press: () => mocks.addListener.mock.calls[0]?.[1](),
    advance: (ms): void => {
      time += ms;
    },
  };
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isNativePlatform.mockReturnValue(true);
  mocks.addListener.mockResolvedValue({ remove: mocks.remove });
  mocks.exitApp.mockResolvedValue();
  mocks.remove.mockResolvedValue();
});

describe('registerBackToExit', () => {
  it('hints on the first press without exiting', () => {
    const { press, onHint } = setup();
    press();
    expect(mocks.addListener).toHaveBeenCalledWith('backButton', expect.any(Function));
    expect(onHint).toHaveBeenCalledTimes(1);
    expect(mocks.exitApp).not.toHaveBeenCalled();
  });

  it('exits on a second press within the window', () => {
    const { press, advance, onHint } = setup();
    press();
    advance(WINDOW_MS);
    press();
    expect(mocks.exitApp).toHaveBeenCalledTimes(1);
    expect(onHint).toHaveBeenCalledTimes(1);
  });

  it('hints again after the window and restarts it from that press', () => {
    const { press, advance, onHint } = setup();
    press();
    advance(WINDOW_MS + 1);
    press();
    expect(onHint).toHaveBeenCalledTimes(2);
    expect(mocks.exitApp).not.toHaveBeenCalled();
    advance(1);
    press();
    expect(mocks.exitApp).toHaveBeenCalledTimes(1);
  });

  it('leaves the exit window alone when the screen handles back itself', () => {
    const { press, onHint } = setup(true);
    press();
    press();
    expect(onHint).not.toHaveBeenCalled();
    expect(mocks.exitApp).not.toHaveBeenCalled();
  });

  it('removes the listener on cleanup', async () => {
    setup().cleanup();
    await vi.waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledTimes(1);
    });
  });

  it('registers nothing on web', () => {
    mocks.isNativePlatform.mockReturnValue(false);
    setup().cleanup();
    expect(mocks.addListener).not.toHaveBeenCalled();
  });
});
