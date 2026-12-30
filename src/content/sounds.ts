import manifest from './sounds.json';

export const SOUND_EVENTS = [
  'tap',
  'place',
  'undo',
  'trash',
  'start',
  'takeoff',
  'hopland',
  'feet',
  'fall',
  'star1',
  'star2',
  'star3',
  'reward',
  'world',
  'ride',
] as const;

export type SoundEvent = (typeof SOUND_EVENTS)[number];

export interface SoundEntry {
  readonly event: SoundEvent;
  /** A file name inside src/render/assets/audio. */
  readonly file: string;
  /** Loudness correction applied when the sound plays, so a file need not be regenerated to change it. */
  readonly gainDb: number;
  /** Playback rate is drawn from 1 +- jitter on every play. */
  readonly jitter: number;
  readonly loop: boolean;
  /** Most instances of this event that may sound at once, 1 to 8; two when absent. */
  readonly voices?: number;
  /** For own work a note naming the tool, for a third-party file the URL it came from. */
  readonly source: string;
  readonly author: string;
  readonly licence: string;
  /** Own files carry the date they were made; third-party files carry the date they were retrieved. */
  readonly date?: string;
  readonly retrieved?: string;
}

export const SOUND_MANIFEST: readonly SoundEntry[] = manifest as readonly SoundEntry[];

const urls = import.meta.glob<string>('../render/assets/audio/*', { query: '?url', import: 'default', eager: true });

/** The bundled URL of each manifest file, by file name; an event without a file is simply absent. */
export const SOUND_URLS: ReadonlyMap<string, string> = new Map(
  Object.entries(urls).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]),
);
