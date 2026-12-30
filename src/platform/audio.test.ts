import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { SoundEntry, SoundEvent } from '../content/sounds';
import {
  RIDE_CUTOFF_HZ,
  RIDE_GAIN,
  RIDE_RATE,
  RIDE_SMOOTHING_S,
  createNullSoundPort,
  createSoundPort,
  type AudioDeps,
  type GestureTarget,
  type SoundPort,
  type SourceLike,
} from './audio';

class FakeParam {
  value = 0;
  targets: { target: number; time: number; constant: number }[] = [];
  cancelled = 0;
  setTargetAtTime(target: number, time: number, constant: number): void {
    this.targets.push({ target, time, constant });
  }
  cancelScheduledValues(): void {
    this.cancelled += 1;
  }
}
class FakeNode {
  connected: unknown[] = [];
  disconnected = 0;
  connect(destination: unknown): void {
    this.connected.push(destination);
  }
  disconnect(): void {
    this.disconnected += 1;
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'allpass';
  frequency = new FakeParam();
}
class FakeSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  started = 0;
  stopped: (number | undefined)[] = [];
  start(): void {
    this.started += 1;
  }
  stop(when?: number): void {
    this.stopped.push(when);
  }
}
class FakeContext {
  state = 'suspended';
  currentTime = 10;
  destination = new FakeNode();
  baseLatency = 0.01;
  outputLatency = 0.04;
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  filters: FakeFilter[] = [];
  stateListeners: (() => void)[] = [];
  resume = vi.fn(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  suspend = vi.fn(() => Promise.resolve());
  decodeAudioData = vi.fn((data: ArrayBuffer): Promise<AudioBuffer> =>
    Promise.resolve({ tag: data.byteLength } as never),
  );
  addEventListener(_type: string, listener: () => void): void {
    this.stateListeners.push(listener);
  }
  changeState(state: string): void {
    this.state = state;
    this.stateListeners.forEach((listener) => {
      listener();
    });
  }
  createBufferSource(): SourceLike {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBiquadFilter(): FakeFilter {
    const filter = new FakeFilter();
    this.filters.push(filter);
    return filter;
  }
}

class FakeTarget implements GestureTarget {
  listeners = new Map<string, () => void>();
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  fire(type: string): void {
    this.listeners.get(type)?.();
  }
}

const entry = (event: SoundEvent, extra: Partial<SoundEntry> = {}): SoundEntry => ({
  event,
  file: `${event}.mp3`,
  gainDb: 0,
  jitter: 0,
  loop: false,
  source: 's',
  author: 'a',
  licence: 'CC0 1.0',
  date: '2026-12-29',
  ...extra,
});

const MANIFEST = [
  entry('tap', { jitter: 0.1, gainDb: -6 }),
  entry('place'),
  entry('ride', { loop: true, file: 'ride.wav' }),
];

interface Rig {
  ctx: FakeContext;
  target: FakeTarget;
  port: SoundPort;
  fetched: string[];
}

const settled = async (): Promise<void> => {
  await vi.waitFor(() => undefined);
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

const rig = async (over: Partial<AudioDeps> = {}, failing: string[] = []): Promise<Rig> => {
  const ctx = new FakeContext();
  const target = new FakeTarget();
  const fetched: string[] = [];
  const port = createSoundPort({
    createContext: () => ctx,
    gestureTarget: target,
    manifest: MANIFEST,
    urls: new Map(MANIFEST.map((e) => [e.file, `/audio/${e.file}`])),
    random: () => 0.5,
    fetchFile: (url) => {
      fetched.push(url);
      if (failing.some((name) => url.endsWith(name))) return Promise.reject(new Error('offline /secret/path'));
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(url.length)) });
    },
    ...over,
  });
  await settled();
  return { ctx, target, port, fetched };
};

const unlocked = async (over: Partial<AudioDeps> = {}, failing: string[] = []): Promise<Rig> => {
  const r = await rig(over, failing);
  r.target.fire('pointerdown');
  return r;
};

let warnSpy: MockInstance<typeof console.warn>;
beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('sound loading', () => {
  it('fetches and decodes every manifest file after construction', async () => {
    const { fetched, ctx, port } = await rig();
    expect(fetched).toEqual(['/audio/tap.mp3', '/audio/place.mp3', '/audio/ride.wav']);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(3);
    expect(port.status()).toMatchObject({ loaded: 3, failed: 0 });
  });

  it('keeps the other sounds working when one file fails and logs only a fixed message', async () => {
    const { ctx, port } = await unlocked({}, ['tap.mp3']);
    expect(port.status()).toMatchObject({ loaded: 2, failed: 1 });
    expect(warnSpy.mock.calls).toEqual([['sound load failed']]);
    port.play('tap');
    expect(ctx.sources).toHaveLength(0);
    port.play('place');
    expect(ctx.sources).toHaveLength(1);
  });

  it('counts a file with no bundled url as failed', async () => {
    const { port } = await rig({ urls: new Map() });
    expect(port.status()).toMatchObject({ loaded: 0, failed: 3 });
  });

  it('counts a response that is not ok and a decode error as failed', async () => {
    const { port } = await rig({
      fetchFile: (url) =>
        Promise.resolve({
          ok: !url.endsWith('tap.mp3'),
          arrayBuffer: () => Promise.reject(new Error('decode')),
        }),
    });
    expect(port.status().failed).toBe(3);
  });

  it('does nothing when asked to play a sound that is not in the manifest', async () => {
    const { ctx, port } = await unlocked();
    port.play('fall');
    expect(ctx.sources).toHaveLength(0);
  });
});

describe('play', () => {
  it('starts one source with the file loudness from gainDb', async () => {
    const { ctx, port } = await unlocked();
    port.play('tap');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0]?.started).toBe(1);
    expect(ctx.gains[0]?.gain.value).toBeCloseTo(10 ** (-6 / 20), 6);
    expect(ctx.sources[0]?.connected).toEqual([ctx.gains[0]]);
    expect(ctx.gains[0]?.connected).toEqual([ctx.destination]);
  });

  it.each([
    [0, 0.9],
    [0.5, 1],
    [1, 1.1],
  ])('draws the pitch from random %s as rate %s within +-jitter', async (draw, rate) => {
    const { ctx, port } = await unlocked({ random: () => draw });
    port.play('tap');
    expect(ctx.sources[0]?.playbackRate.value).toBeCloseTo(rate, 6);
  });

  it('keeps the pitch exact for a sound without jitter', async () => {
    const { ctx, port } = await unlocked({ random: () => 0 });
    port.play('place');
    expect(ctx.sources[0]?.playbackRate.value).toBe(1);
  });

  it('keeps at most the manifest voices of one event and fades out the oldest for the newest', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('tap', { voices: 2 })] });
    port.play('tap');
    port.play('tap');
    port.play('tap');
    expect(ctx.sources).toHaveLength(3);
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([1, 0, 0]);
    expect(ctx.sources[0]?.stopped[0]).toBeCloseTo(ctx.currentTime + 0.015, 6);
    expect(ctx.gains[0]?.gain.targets[0]?.target).toBe(0);
    expect(ctx.gains[0]?.gain.cancelled).toBe(1);
    expect(ctx.sources[2]?.started).toBe(1);
    port.play('tap');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([1, 1, 0, 0]);
  });

  it('allows two voices of an event that names no limit', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('tap')] });
    port.play('tap');
    port.play('tap');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([0, 0]);
    port.play('tap');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([1, 0, 0]);
  });

  it('counts a voice that ended as free and leaves other events alone', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('tap', { voices: 1 }), entry('place', { voices: 1 })] });
    port.play('tap');
    port.play('place');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([0, 0]);
    ctx.sources[0]?.onended?.();
    port.play('tap');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([0, 0, 0]);
    port.play('tap');
    expect(ctx.sources.map((source) => source.stopped.length)).toEqual([0, 0, 1, 0]);
  });

  it('still draws the pitch for a sound that takes the place of an older one', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('tap', { voices: 1, jitter: 0.1 })], random: () => 1 });
    port.play('tap');
    port.play('tap');
    expect(ctx.sources[1]?.playbackRate.value).toBeCloseTo(1.1, 6);
  });

  it('starts voices again after the background silenced them', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('tap', { voices: 1 })] });
    port.play('tap');
    port.setActive(false);
    port.setActive(true);
    port.play('tap');
    expect(ctx.sources[1]?.stopped).toEqual([]);
  });

  it('plays nothing while disabled and again once enabled', async () => {
    const { ctx, port } = await unlocked();
    port.setEnabled(false);
    port.play('place');
    expect(ctx.sources).toHaveLength(0);
    port.setEnabled(true);
    expect(ctx.sources).toHaveLength(0);
    port.play('place');
    expect(ctx.sources).toHaveLength(1);
  });

  it('silences sounds that are already playing when disabled', async () => {
    const { ctx, port } = await unlocked();
    port.play('place');
    port.setEnabled(false);
    expect(ctx.sources[0]?.stopped).toHaveLength(1);
  });

  it('plays nothing before the first gesture', async () => {
    const { ctx, port } = await rig();
    port.play('place');
    expect(ctx.sources).toHaveLength(0);
  });

  it('plays nothing in the background', async () => {
    const { ctx, port } = await unlocked();
    port.setActive(false);
    port.play('place');
    expect(ctx.sources).toHaveLength(0);
  });

  it('releases a finished source', async () => {
    const { ctx, port } = await unlocked();
    port.play('place');
    ctx.sources[0]?.onended?.();
    expect(ctx.gains[0]?.disconnected).toBe(1);
    port.setEnabled(false);
    expect(ctx.sources[0]?.stopped).toHaveLength(0);
  });

  it('never throws into the game when the context fails', async () => {
    const { ctx, port } = await unlocked();
    ctx.createBufferSource = (): never => {
      throw new Error('boom');
    };
    expect(() => {
      port.play('place');
    }).not.toThrow();
    expect(warnSpy).toHaveBeenLastCalledWith('sound failed');
  });
});

describe('unavailable audio', () => {
  it('gives a working silent port when the context constructor throws', () => {
    const port = createSoundPort({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    expect(() => {
      port.play('tap');
      port.startRide();
      port.setRideSpeed(1);
      port.stopRide();
      port.setEnabled(false);
      port.setActive(false);
    }).not.toThrow();
    expect(port.status()).toMatchObject({ state: 'off', enabled: false, active: false });
    expect(warnSpy).toHaveBeenCalledWith('sound unavailable');
  });

  it('gives a working silent port when there is no AudioContext at all', () => {
    const port = createSoundPort({ createContext: () => undefined as never });
    port.play('tap');
    expect(port.status().state).toBe('off');
  });

  it('reports on and off flags from the null port', () => {
    const port = createNullSoundPort();
    expect(port.status()).toEqual({ state: 'off', loaded: 0, failed: 0, enabled: true, active: true });
  });

  it('does not wait for the files before returning the port', () => {
    const never = new Promise<never>(() => undefined);
    const port = createSoundPort({
      createContext: () => new FakeContext(),
      gestureTarget: new FakeTarget(),
      manifest: MANIFEST,
      urls: new Map(MANIFEST.map((e) => [e.file, e.file])),
      fetchFile: () => never,
    });
    expect(port.status()).toMatchObject({ loaded: 0, failed: 0 });
  });
});

describe('unlocking', () => {
  it('resumes the context on the first gesture, then stops listening once it is running', async () => {
    const { ctx, target } = await rig();
    expect(ctx.resume).not.toHaveBeenCalled();
    target.fire('touchend');
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(target.listeners.size).toBe(2);
    await settled();
    expect(target.listeners.size).toBe(0);
  });

  it('keeps listening when the resume resolves but the context is not running', async () => {
    const { ctx, target } = await rig();
    ctx.resume.mockImplementation(() => Promise.resolve());
    target.fire('pointerdown');
    await settled();
    expect(target.listeners.size).toBe(2);
  });

  it('retries on the next gesture after a rejected resume', async () => {
    const { ctx, target, port } = await rig();
    ctx.resume.mockRejectedValueOnce(new Error('blocked'));
    target.fire('pointerdown');
    await settled();
    expect(target.listeners.size).toBe(2);
    target.fire('touchend');
    await settled();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(target.listeners.size).toBe(0);
    expect(port.status().state).toBe('running');
  });

  it('runs only one resume at a time', async () => {
    const { ctx, target } = await rig();
    ctx.resume.mockImplementation(() => new Promise<void>(() => undefined));
    target.fire('pointerdown');
    target.fire('touchend');
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it.each(['interrupted', 'suspended'])('listens for a gesture again when the context turns %s', async (state) => {
    const { ctx, target } = await unlocked();
    await settled();
    expect(target.listeners.size).toBe(0);
    ctx.changeState(state);
    expect(target.listeners.size).toBe(2);
    target.fire('pointerdown');
    await settled();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(target.listeners.size).toBe(0);
  });

  it('does not listen again when the suspend was ours', async () => {
    const { ctx, target, port } = await unlocked();
    await settled();
    port.setActive(false);
    ctx.changeState('suspended');
    expect(target.listeners.size).toBe(0);
  });

  it('does not listen again for a state change before any gesture', async () => {
    const { ctx, target } = await rig();
    target.listeners.clear();
    ctx.changeState('interrupted');
    expect(target.listeners.size).toBe(0);
  });

  it('does not resume while disabled but does once enabled', async () => {
    const { ctx, target, port } = await rig();
    port.setEnabled(false);
    target.fire('pointerdown');
    expect(ctx.resume).not.toHaveBeenCalled();
    port.setEnabled(true);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('survives a resume that is rejected', async () => {
    const { ctx, target } = await rig();
    ctx.resume.mockRejectedValue(new Error('blocked'));
    target.fire('pointerdown');
    await settled();
    expect(warnSpy).toHaveBeenLastCalledWith('sound failed');
  });
});

describe('background', () => {
  it('suspends the context and stops the ride when the app goes inactive', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setActive(false);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.sources[0]?.stopped).toHaveLength(1);
    expect(port.status().active).toBe(false);
  });

  it('leaves no ride fade scheduled past the current time when the app goes inactive', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setRideSpeed(1);
    const gain = ctx.gains[0]?.gain;
    port.setActive(false);
    expect(ctx.sources[0]?.stopped).toEqual([ctx.currentTime]);
    expect(gain?.cancelled).toBeGreaterThan(0);
    expect(gain?.value).toBe(0);
    expect(gain?.targets.filter((entry) => entry.time > ctx.currentTime)).toEqual([]);
    expect(gain?.targets.at(-1)?.target).not.toBe(0);
  });

  it('never un-silences the ride on return', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setActive(false);
    const gain = ctx.gains[0]?.gain;
    const targets = gain?.targets.length;
    port.setActive(true);
    expect(gain?.value).toBe(0);
    expect(gain?.targets).toHaveLength(targets ?? -1);
    expect(ctx.sources).toHaveLength(1);
  });

  it('silences one-shot sounds that are still playing when the app goes inactive', async () => {
    const { ctx, port } = await unlocked();
    port.play('place');
    port.setActive(false);
    expect(ctx.sources[0]?.stopped).toHaveLength(1);
  });

  it('resumes on return without restarting the ride', async () => {
    const { ctx, port } = await unlocked();
    await settled();
    port.startRide();
    port.setActive(false);
    ctx.resume.mockClear();
    port.setActive(true);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.sources).toHaveLength(1);
  });

  it('resumes again when a quick leave and return found the first resume still in flight', async () => {
    const { ctx, target, port } = await rig();
    let settle = (): void => undefined;
    ctx.resume.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    target.fire('pointerdown');
    port.setActive(false);
    ctx.state = 'suspended';
    port.setActive(true);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    settle();
    await settled();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(port.status().state).toBe('running');
  });

  it('asks for one more resume at most, even when the context never runs', async () => {
    const { ctx, target, port } = await rig();
    let settle = (): void => undefined;
    ctx.resume.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    target.fire('pointerdown');
    port.setActive(false);
    port.setActive(true);
    settle();
    await settled();
    settle();
    await settled();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('plays the first tap after a return on a context that is still resuming', async () => {
    const { ctx, target, port } = await rig();
    ctx.resume.mockImplementation(() => new Promise<void>(() => undefined));
    target.fire('pointerdown');
    port.setActive(false);
    port.setActive(true);
    port.play('tap');
    expect(ctx.sources[0]?.started).toBe(1);
  });

  it('does not resume on return while disabled', async () => {
    const { ctx, port } = await unlocked();
    port.setEnabled(false);
    port.setActive(false);
    ctx.resume.mockClear();
    port.setActive(true);
    expect(ctx.resume).not.toHaveBeenCalled();
  });
});

describe('ride loop', () => {
  it('loops through a low-pass filter and a gain node', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    const source = ctx.sources[0];
    expect(source?.loop).toBe(true);
    expect(ctx.filters[0]?.type).toBe('lowpass');
    expect(source?.connected).toEqual([ctx.filters[0]]);
    expect(ctx.filters[0]?.connected).toEqual([ctx.gains[0]]);
    expect(ctx.gains[0]?.connected).toEqual([ctx.destination]);
  });

  it('starts at the slowest settings', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    expect(ctx.sources[0]?.playbackRate.value).toBe(RIDE_RATE.base);
    expect(ctx.gains[0]?.gain.value).toBe(RIDE_GAIN.base);
    expect(ctx.filters[0]?.frequency.value).toBe(RIDE_CUTOFF_HZ.base);
  });

  it('maps speed to rate, gain and cutoff, smoothed', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setRideSpeed(0.5);
    const at = (param: FakeParam | undefined): { target: number; time: number; constant: number } | undefined =>
      param?.targets.at(-1);
    expect(at(ctx.sources[0]?.playbackRate)).toEqual({ target: 1.125, time: 10, constant: RIDE_SMOOTHING_S });
    expect(at(ctx.gains[0]?.gain)?.target).toBeCloseTo(0.25 + 1.75 * 0.25, 9);
    expect(at(ctx.filters[0]?.frequency)?.target).toBe(3300);
  });

  it('clamps speed to 0..1 and ignores garbage', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setRideSpeed(7);
    expect(ctx.filters[0]?.frequency.targets.at(-1)?.target).toBe(6000);
    port.setRideSpeed(-3);
    expect(ctx.filters[0]?.frequency.targets.at(-1)?.target).toBe(600);
    port.setRideSpeed(Number.NaN);
    expect(ctx.filters[0]?.frequency.targets.at(-1)?.target).toBe(600);
  });

  it('starts at the speed set before the start', async () => {
    const { ctx, port } = await unlocked();
    port.setRideSpeed(1);
    port.startRide();
    expect(ctx.filters[0]?.frequency.value).toBe(6000);
    expect(ctx.gains[0]?.gain.value).toBe(2);
  });

  it('applies the ride file loudness from gainDb', async () => {
    const { ctx, port } = await unlocked({ manifest: [entry('ride', { file: 'ride.wav', gainDb: 6, loop: true })] });
    port.startRide();
    expect(ctx.gains[0]?.gain.value).toBeCloseTo(RIDE_GAIN.base * 10 ** (6 / 20), 6);
  });

  it('does not start a second loop when started twice', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.startRide();
    expect(ctx.sources).toHaveLength(1);
  });

  it('fades out quickly on stop and ignores a second stop', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.stopRide();
    port.stopRide();
    expect(ctx.sources[0]?.stopped).toEqual([10.05]);
    expect(ctx.gains[0]?.gain.targets.at(-1)?.target).toBe(0);
    ctx.sources[0]?.onended?.();
    expect(ctx.gains[0]?.disconnected).toBe(1);
  });

  it('fades out over the time it is given', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.stopRide(0.15);
    expect(ctx.sources[0]?.stopped).toEqual([10.15]);
  });

  it('stops a loop only once, however often it is told to during the fade', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.stopRide(0.15);
    port.stopRide(0.15);
    port.stopRide();
    expect(ctx.sources[0]?.stopped).toEqual([10.15]);
  });

  it('starts a loop of its own while the last one still fades', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.stopRide(0.15);
    port.startRide();
    ctx.sources[0]?.onended?.();
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1]?.stopped).toEqual([]);
    expect(ctx.gains.map((gain) => gain.disconnected)).toEqual([1, 0]);
    port.stopRide();
    expect(ctx.sources[0]?.stopped).toEqual([10.15]);
    expect(ctx.sources[1]?.stopped).toHaveLength(1);
  });

  it('can start again after a stop', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.stopRide();
    port.startRide();
    expect(ctx.sources).toHaveLength(2);
  });

  it('stops the loop when disabled and does not restart it when enabled', async () => {
    const { ctx, port } = await unlocked();
    port.startRide();
    port.setEnabled(false);
    expect(ctx.sources[0]?.stopped).toEqual([ctx.currentTime]);
    expect(ctx.gains[0]?.gain.value).toBe(0);
    port.setEnabled(true);
    expect(ctx.sources).toHaveLength(1);
  });

  it('does not start while disabled', async () => {
    const { ctx, port } = await unlocked();
    port.setEnabled(false);
    port.startRide();
    expect(ctx.sources).toHaveLength(0);
  });

  it('ignores speed changes with no loop running', async () => {
    const { port } = await unlocked();
    expect(() => {
      port.setRideSpeed(0.4);
    }).not.toThrow();
  });
});

describe('status', () => {
  it('reports the context state, latencies and flags', async () => {
    const { ctx, port } = await unlocked();
    ctx.state = 'running';
    expect(port.status()).toEqual({
      state: 'running',
      baseLatency: 0.01,
      outputLatency: 0.04,
      loaded: 3,
      failed: 0,
      enabled: true,
      active: true,
    });
  });

  it('leaves out latencies the browser does not report', async () => {
    const ctx = new FakeContext();
    Reflect.deleteProperty(ctx, 'outputLatency');
    Reflect.deleteProperty(ctx, 'baseLatency');
    const { port } = await rig({ createContext: () => ctx });
    expect(port.status()).not.toHaveProperty('outputLatency');
  });
});
