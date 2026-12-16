import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lockLandscape } from './orientation';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn<() => boolean>(),
  lock: vi.fn<(options: { orientation: string }) => Promise<void>>(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/screen-orientation', () => ({ ScreenOrientation: { lock: mocks.lock } }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lock.mockResolvedValue();
});

describe('lockLandscape', () => {
  it('skips the lock on web', async () => {
    mocks.isNativePlatform.mockReturnValue(false);
    await lockLandscape();
    expect(mocks.lock).not.toHaveBeenCalled();
  });

  it('locks to landscape on native', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    await lockLandscape();
    expect(mocks.lock).toHaveBeenCalledWith({ orientation: 'landscape' });
  });

  it('swallows a rejected lock', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.lock.mockRejectedValue(new Error('unsupported'));
    await expect(lockLandscape()).resolves.toBeUndefined();
  });
});
