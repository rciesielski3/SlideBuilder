declare const APP_VERSION: string;

interface ImportMetaEnv {
  /** "1" in a production build turns sound on; the Play release leaves it unset. */
  readonly VITE_AUDIO?: string;
}
