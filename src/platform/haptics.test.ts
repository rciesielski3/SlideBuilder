import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImpactStyle, NotificationType } from '@capacitor/haptics';
import { createHapticsPort, createNullHapticsPort, type HapticsPlugin } from './haptics';

const fakePlugin = (): { [K in keyof HapticsPlugin]: ReturnType<typeof vi.fn<HapticsPlugin[K]>> } => ({
  impact: vi.fn<HapticsPlugin['impact']>().mockResolvedValue(),
  notification: vi.fn<HapticsPlugin['notification']>().mockResolvedValue(),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('haptics port', () => {
  it('maps each kind to the plugin call of the plan on a native platform', () => {
    const plugin = fakePlugin();
    const port = createHapticsPort({ plugin, isNative: () => true });
    port.fire('light');
    port.fire('medium');
    port.fire('success');
    expect(plugin.impact.mock.calls).toEqual([[{ style: ImpactStyle.Light }], [{ style: ImpactStyle.Medium }]]);
    expect(plugin.notification.mock.calls).toEqual([[{ type: NotificationType.Success }]]);
  });

  it('does nothing in the browser', () => {
    const plugin = fakePlugin();
    createHapticsPort({ plugin, isNative: () => false }).fire('medium');
    expect(plugin.impact).not.toHaveBeenCalled();
  });

  it('does nothing while switched off and resumes when switched on', () => {
    const plugin = fakePlugin();
    const port = createHapticsPort({ plugin, isNative: () => true });
    port.setEnabled(false);
    port.fire('light');
    expect(plugin.impact).not.toHaveBeenCalled();
    port.setEnabled(true);
    port.fire('light');
    expect(plugin.impact).toHaveBeenCalledTimes(1);
  });

  it('survives a plugin that throws or rejects and warns with a fixed message', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const plugin = fakePlugin();
    plugin.impact.mockImplementationOnce(() => {
      throw new Error('secret detail');
    });
    plugin.notification.mockRejectedValueOnce(new Error('secret detail'));
    const port = createHapticsPort({ plugin, isNative: () => true });
    expect(() => {
      port.fire('light');
      port.fire('success');
    }).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(warn.mock.calls).toEqual([['haptics failed'], ['haptics failed']]);
  });

  it('does not wait for the plugin', () => {
    const plugin = fakePlugin();
    plugin.impact.mockReturnValue(new Promise(() => undefined));
    expect(() => {
      createHapticsPort({ plugin, isNative: () => true }).fire('light');
    }).not.toThrow();
  });

  it('has a null port that ignores everything', () => {
    const port = createNullHapticsPort();
    expect(() => {
      port.setEnabled(false);
      port.fire('success');
    }).not.toThrow();
  });
});
