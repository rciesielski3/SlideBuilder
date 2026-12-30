import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onAppActiveChange } from './appState';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn<() => boolean>(),
  addListener:
    vi.fn<
      (event: string, listener: (state: { isActive: boolean }) => void) => Promise<{ remove: () => Promise<void> }>
    >(),
  remove: vi.fn<() => Promise<void>>(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener } }));

const doc = {
  visibilityState: 'visible',
  handlers: new Set<() => void>(),
  addEventListener: (_: string, fn: () => void): void => void doc.handlers.add(fn),
  removeEventListener: (_: string, fn: () => void): void => void doc.handlers.delete(fn),
};

beforeEach(() => {
  vi.resetAllMocks();
  doc.handlers.clear();
  doc.visibilityState = 'visible';
  vi.stubGlobal('document', doc);
  mocks.isNativePlatform.mockReturnValue(true);
  mocks.addListener.mockResolvedValue({ remove: mocks.remove });
  mocks.remove.mockResolvedValue();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('onAppActiveChange', () => {
  it('reports the native app state on every change', () => {
    const callback = vi.fn<(active: boolean) => void>();
    onAppActiveChange(callback);
    expect(mocks.addListener).toHaveBeenCalledWith('appStateChange', expect.any(Function));
    mocks.addListener.mock.calls[0]?.[1]({ isActive: false });
    mocks.addListener.mock.calls[0]?.[1]({ isActive: true });
    expect(callback.mock.calls).toEqual([[false], [true]]);
  });

  it('stops listening natively when told to', async () => {
    onAppActiveChange(vi.fn())();
    await vi.waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledTimes(1);
    });
  });

  it('follows the page visibility in a browser', () => {
    mocks.isNativePlatform.mockReturnValue(false);
    const callback = vi.fn<(active: boolean) => void>();
    const stop = onAppActiveChange(callback);
    expect(mocks.addListener).not.toHaveBeenCalled();
    doc.visibilityState = 'hidden';
    doc.handlers.forEach((fn) => {
      fn();
    });
    doc.visibilityState = 'visible';
    doc.handlers.forEach((fn) => {
      fn();
    });
    expect(callback.mock.calls).toEqual([[false], [true]]);
    stop();
    expect(doc.handlers.size).toBe(0);
  });
});
