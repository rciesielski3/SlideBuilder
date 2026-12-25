import { Capacitor } from '@capacitor/core';

export const EXTERNAL_LINKS = {
  contact: { url: 'https://rciesielski.dev/contact?app=slide-builder', label: 'rciesielski.dev/contact' },
  privacy: { url: 'https://rciesielski.dev/privacy-policy/', label: 'rciesielski.dev/privacy-policy' },
} as const;

export type ExternalLink = keyof typeof EXTERNAL_LINKS;

export interface LinkEnv {
  readonly native: boolean;
  readonly assign: (url: string) => void;
  readonly open: (url: string) => void;
}

const browserEnv = (): LinkEnv => ({
  native: Capacitor.isNativePlatform(),
  assign: (url): void => {
    window.location.assign(url);
  },
  open: (url): void => {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
});

// the Android WebView has no second window, but its bridge hands a foreign address to the system as ACTION_VIEW and
// keeps the game page where it is; a browser tab needs the window instead
export const openExternal = (link: ExternalLink, env: LinkEnv = browserEnv()): void => {
  const { url } = EXTERNAL_LINKS[link];
  if (env.native) env.assign(url);
  else env.open(url);
};
