import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onAppResume } from './appResume';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn<() => boolean>(),
  addListener: vi.fn<(event: string, listener: () => void) => Promise<{ remove: () => Promise<void> }>>(),
  remove: vi.fn<() => Promise<void>>(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener } }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isNativePlatform.mockReturnValue(true);
  mocks.addListener.mockResolvedValue({ remove: mocks.remove });
  mocks.remove.mockResolvedValue();
});

describe('onAppResume', () => {
  it('calls back every time the app returns to the foreground', () => {
    const callback = vi.fn<() => void>();
    onAppResume(callback);
    expect(mocks.addListener).toHaveBeenCalledWith('resume', expect.any(Function));
    mocks.addListener.mock.calls[0]?.[1]();
    mocks.addListener.mock.calls[0]?.[1]();
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('stops listening when told to', async () => {
    onAppResume(vi.fn())();
    await vi.waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledTimes(1);
    });
  });

  it('listens to nothing in a browser', () => {
    mocks.isNativePlatform.mockReturnValue(false);
    onAppResume(vi.fn())();
    expect(mocks.addListener).not.toHaveBeenCalled();
  });
});
