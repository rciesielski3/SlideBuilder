import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppActive, onAppActiveChange } from './appState';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn<() => boolean>(),
  addListener:
    vi.fn<
      (event: string, listener: (state: { isActive: boolean }) => void) => Promise<{ remove: () => Promise<void> }>
    >(),
  remove: vi.fn<() => Promise<void>>(),
  getState: vi.fn<() => Promise<{ isActive: boolean }>>(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener, getState: mocks.getState } }));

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

describe('initialAppActive', () => {
  it('reads the native app state', async () => {
    mocks.getState.mockResolvedValue({ isActive: false });
    await expect(initialAppActive()).resolves.toBe(false);
  });

  it('assumes active when the native state cannot be read', async () => {
    mocks.getState.mockRejectedValue(new Error('no bridge'));
    await expect(initialAppActive()).resolves.toBe(true);
  });

  it('reads the page visibility in a browser', async () => {
    mocks.isNativePlatform.mockReturnValue(false);
    doc.visibilityState = 'hidden';
    await expect(initialAppActive()).resolves.toBe(false);
    doc.visibilityState = 'visible';
    await expect(initialAppActive()).resolves.toBe(true);
    expect(mocks.getState).not.toHaveBeenCalled();
  });
});
