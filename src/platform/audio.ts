import { SOUND_MANIFEST, SOUND_URLS, type SoundEntry, type SoundEvent } from '../content/sounds';
import { warn } from './preferences';

export interface AudioStatus {
  /** The Web Audio context state, or 'off' when there is no engine. */
  readonly state: string;
  readonly baseLatency?: number;
  readonly outputLatency?: number;
  readonly loaded: number;
  readonly failed: number;
  readonly enabled: boolean;
  readonly active: boolean;
}

export interface SoundPort {
  play: (event: SoundEvent) => void;
  startRide: () => void;
  /** 0 is a crawl, 1 is the fastest the ride gets. */
  setRideSpeed: (speed: number) => void;
  /** `fadeS` for a slower fade than the usual one. */
  stopRide: (fadeS?: number) => void;
  setEnabled: (enabled: boolean) => void;
  /** False while the app is in the background. */
  setActive: (active: boolean) => void;
  status: () => AudioStatus;
}

export const RIDE_RATE = { base: 0.75, span: 0.75 };
export const RIDE_GAIN = { base: 0.25, span: 1.75 };
export const RIDE_CUTOFF_HZ = { base: 600, span: 5400 };
export const RIDE_SMOOTHING_S = 0.15;
export const RIDE_FADE_OUT_S = 0.05;
const MASTER_GAIN = 1;
const GESTURES = ['pointerdown', 'touchend'] as const;

interface ParamLike {
  value: number;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues(startTime: number): unknown;
}
interface NodeLike {
  connect(destination: NodeLike): unknown;
  disconnect(): void;
}
interface GainLike extends NodeLike {
  gain: ParamLike;
}
interface FilterLike extends NodeLike {
  type: BiquadFilterType;
  frequency: ParamLike;
}
export interface SourceLike extends NodeLike {
  buffer: AudioBuffer | null;
  loop: boolean;
  playbackRate: ParamLike;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface ContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: NodeLike;
  readonly baseLatency?: number;
  readonly outputLatency?: number;
  createBufferSource(): SourceLike;
  createGain(): GainLike;
  createBiquadFilter(): FilterLike;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  addEventListener?(type: 'statechange', listener: () => void): void;
}
export interface GestureTarget {
  addEventListener(type: string, listener: () => void, options: { capture: boolean }): void;
  removeEventListener(type: string, listener: () => void, options: { capture: boolean }): void;
}
export interface AudioDeps {
  readonly createContext?: () => ContextLike;
  readonly fetchFile?: (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
  readonly random?: () => number;
  readonly gestureTarget?: GestureTarget;
  readonly manifest?: readonly SoundEntry[];
  readonly urls?: ReadonlyMap<string, string>;
}

export const createNullSoundPort = (): SoundPort => {
  let enabled = true;
  let active = true;
  return {
    play: () => undefined,
    startRide: () => undefined,
    setRideSpeed: () => undefined,
    stopRide: () => undefined,
    setEnabled: (next): void => {
      enabled = next;
    },
    setActive: (next): void => {
      active = next;
    },
    status: () => ({ state: 'off', loaded: 0, failed: 0, enabled, active }),
  };
};

interface Voice {
  readonly source: SourceLike;
  readonly gain: GainLike;
}

export const DEFAULT_VOICES = 2;
export const STEAL_FADE_S = 0.015;

interface Ride {
  readonly source: SourceLike;
  readonly filter: FilterLike;
  readonly gain: GainLike;
}

const factor = (db: number): number => 10 ** (db / 20);
const clamp01 = (value: number): number => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

const defaultContext = (): ContextLike | undefined => {
  const scope = globalThis as { AudioContext?: new () => ContextLike; webkitAudioContext?: new () => ContextLike };
  const contextClass = scope.AudioContext ?? scope.webkitAudioContext;
  return contextClass ? new contextClass() : undefined;
};

export const createSoundPort = (deps: AudioDeps = {}): SoundPort => {
  const manifest = deps.manifest ?? SOUND_MANIFEST;
  const urls = deps.urls ?? SOUND_URLS;
  const random = deps.random ?? Math.random;
  const fetchFile = deps.fetchFile ?? ((url: string): ReturnType<NonNullable<AudioDeps['fetchFile']>> => fetch(url));

  let ctx: ContextLike | undefined;
  try {
    ctx = (deps.createContext ?? defaultContext)();
  } catch {
    warn('sound unavailable');
  }
  if (!ctx) return createNullSoundPort();
  const context = ctx;

  const buffers = new Map<SoundEvent, AudioBuffer>();
  const entries = new Map<SoundEvent, SoundEntry>(manifest.map((entry) => [entry.event, entry]));
  const live = new Set<SourceLike>();
  const voicesOf = new Map<SoundEvent, Voice[]>();
  let loaded = 0;
  let failed = 0;
  let enabled = true;
  let active = true;
  let unlocked = false;
  let rideSpeed = 0;
  let ride: Ride | undefined;

  const guarded =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A): void => {
      try {
        action(...args);
      } catch {
        warn('sound failed');
      }
    };
  const settle = (result: Promise<void> | undefined): void => {
    void Promise.resolve(result).catch(() => {
      warn('sound failed');
    });
  };
  const audible = (): boolean => enabled && active;

  const load = async (entry: SoundEntry): Promise<void> => {
    try {
      const url = urls.get(entry.file);
      if (!url) throw new Error('no url');
      const response = await fetchFile(url);
      if (!response.ok) throw new Error('not ok');
      buffers.set(entry.event, await context.decodeAudioData(await response.arrayBuffer()));
      loaded += 1;
    } catch {
      failed += 1;
      warn('sound load failed');
    }
  };
  void Promise.all(manifest.map(load));

  const silenceOneShots = (): void => {
    for (const source of live) {
      try {
        source.stop();
      } catch {
        // a source that already ended throws on stop
      }
    }
    live.clear();
    voicesOf.clear();
  };

  // the newest sound is always heard; the oldest of the same event gives way with a short fade, not a click
  const steal = ({ source, gain }: Voice): void => {
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, STEAL_FADE_S / 3);
    source.stop(now + STEAL_FADE_S);
  };

  const rideParams = (speed: number, entry: SoundEntry | undefined): [number, number, number] => [
    RIDE_RATE.base + RIDE_RATE.span * speed,
    factor(entry?.gainDb ?? 0) * (RIDE_GAIN.base + RIDE_GAIN.span * speed * speed),
    RIDE_CUTOFF_HZ.base + RIDE_CUTOFF_HZ.span * speed,
  ];

  const stopRideWith = (fadeS: number): void => {
    const current = ride;
    if (!current) return;
    ride = undefined;
    const now = context.currentTime;
    current.gain.gain.cancelScheduledValues(now);
    if (fadeS > 0) current.gain.gain.setTargetAtTime(0, now, fadeS / 3);
    else current.gain.gain.value = 0;
    current.source.onended = (): void => {
      current.gain.disconnect();
    };
    current.source.stop(now + fadeS);
  };
  const stopRideNow = (fadeS = RIDE_FADE_OUT_S): void => {
    stopRideWith(fadeS);
  };
  const silenceRide = (): void => {
    stopRideWith(0);
  };

  const target = deps.gestureTarget ?? (typeof document === 'undefined' ? undefined : document);
  let armed = false;
  let resuming = false;
  // a resume was asked for while another was in flight; the first one may have been overtaken by a suspend
  let resumeAgain = false;
  const arm = (): void => {
    if (armed) return;
    armed = true;
    for (const type of GESTURES) target?.addEventListener(type, unlock, { capture: true });
  };
  const disarm = (): void => {
    armed = false;
    for (const type of GESTURES) target?.removeEventListener(type, unlock, { capture: true });
  };
  const resumeIfWanted = (): void => {
    if (!unlocked || !audible()) return;
    if (resuming) {
      resumeAgain = true;
      return;
    }
    resuming = true;
    void new Promise<void>((resolve) => {
      resolve(context.resume());
    })
      .then(() => {
        if (context.state === 'running') disarm();
      })
      .catch(() => {
        warn('sound failed');
      })
      .finally(() => {
        resuming = false;
        const again = resumeAgain;
        resumeAgain = false;
        if (again && context.state !== 'running') resumeIfWanted();
      });
  };
  function unlock(): void {
    guarded((): void => {
      unlocked = true;
      resumeIfWanted();
    })();
  }
  arm();
  context.addEventListener?.('statechange', () => {
    if (unlocked && audible() && (context.state === 'suspended' || context.state === 'interrupted')) arm();
  });

  return {
    play: guarded((event) => {
      const buffer = buffers.get(event);
      const entry = entries.get(event);
      if (!buffer || !entry || !unlocked || !audible()) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = 1 + (random() * 2 - 1) * entry.jitter;
      gain.gain.value = MASTER_GAIN * factor(entry.gainDb);
      source.connect(gain);
      gain.connect(context.destination);
      const voices = voicesOf.get(event) ?? [];
      voicesOf.set(event, voices);
      const voice = { source, gain };
      voices.push(voice);
      live.add(source);
      source.onended = (): void => {
        live.delete(source);
        gain.disconnect();
        const at = voices.indexOf(voice);
        if (at !== -1) voices.splice(at, 1);
      };
      while (voices.length > (entry.voices ?? DEFAULT_VOICES)) {
        const oldest = voices.shift();
        if (oldest) steal(oldest);
      }
      source.start();
    }),
    startRide: guarded(() => {
      const buffer = buffers.get('ride');
      if (ride || !buffer || !unlocked || !audible()) return;
      const entry = entries.get('ride');
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const [rate, level, cutoff] = rideParams(rideSpeed, entry);
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      gain.gain.value = MASTER_GAIN * level;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      source.start();
      ride = { source, filter, gain };
    }),
    setRideSpeed: guarded((speed) => {
      rideSpeed = clamp01(speed);
      if (!ride) return;
      const [rate, level, cutoff] = rideParams(rideSpeed, entries.get('ride'));
      const now = context.currentTime;
      ride.source.playbackRate.setTargetAtTime(rate, now, RIDE_SMOOTHING_S);
      ride.gain.gain.setTargetAtTime(MASTER_GAIN * level, now, RIDE_SMOOTHING_S);
      ride.filter.frequency.setTargetAtTime(cutoff, now, RIDE_SMOOTHING_S);
    }),
    stopRide: guarded(stopRideNow),
    setEnabled: guarded((next) => {
      enabled = next;
      if (!enabled) {
        silenceRide();
        silenceOneShots();
      } else resumeIfWanted();
    }),
    setActive: guarded((next) => {
      active = next;
      if (!active) {
        silenceRide();
        silenceOneShots();
        settle(context.suspend());
      } else resumeIfWanted();
    }),
    status: () => ({
      state: context.state,
      ...(context.baseLatency !== undefined && { baseLatency: context.baseLatency }),
      ...(context.outputLatency !== undefined && { outputLatency: context.outputLatency }),
      loaded,
      failed,
      enabled,
      active,
    }),
  };
};
