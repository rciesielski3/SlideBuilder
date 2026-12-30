import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { warn } from './preferences';

export type HapticKind = 'light' | 'medium' | 'success';

export interface HapticsPort {
  fire: (kind: HapticKind) => void;
  setEnabled: (enabled: boolean) => void;
}

export interface HapticsPlugin {
  impact: (options: { style: ImpactStyle }) => Promise<void>;
  notification: (options: { type: NotificationType }) => Promise<void>;
}

export interface HapticsDeps {
  readonly plugin?: HapticsPlugin;
  readonly isNative?: () => boolean;
}

export const createNullHapticsPort = (): HapticsPort => ({
  fire: () => undefined,
  setEnabled: () => undefined,
});

// https://capacitorjs.com/docs/apis/haptics
const run = (plugin: HapticsPlugin, kind: HapticKind): Promise<void> => {
  switch (kind) {
    case 'light':
      return plugin.impact({ style: ImpactStyle.Light });
    case 'medium':
      return plugin.impact({ style: ImpactStyle.Medium });
    case 'success':
      return plugin.notification({ type: NotificationType.Success });
  }
};

export const createHapticsPort = ({
  plugin = Haptics,
  isNative = (): boolean => Capacitor.isNativePlatform(),
}: HapticsDeps = {}): HapticsPort => {
  let enabled = true;
  return {
    fire: (kind): void => {
      if (!enabled) return;
      try {
        if (!isNative()) return;
        void run(plugin, kind).catch(() => {
          warn('haptics failed');
        });
      } catch {
        warn('haptics failed');
      }
    },
    setEnabled: (next): void => {
      enabled = next;
    },
  };
};
