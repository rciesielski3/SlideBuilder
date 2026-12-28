import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, devices, type Browser, type Page } from '@playwright/test';
import { preview } from 'vite';
import {
  buildTrack as buildTrackNodes,
  DEMO_TRACK,
  draftSpec,
  needsRagdoll,
  simulateRide,
  type PieceKind,
} from '../src/core';
import { randomPieces } from '../src/core/simReport';
import { createRng } from '../src/core/utils/rng';
import type { DebugState } from '../src/render/debugTypes';
import type { ButtonId } from '../src/render/utils/flow';

const SEED = 1;
const TRACKS = 10;
const MAX_ATTEMPTS = 500;
const REPEATS = 5;
const CPU_RATES = [1, 4, 6];
const PORT = 4179;
const APP_ID = 'com.adateo.slidebuilder.dev';
const TIMEOUT_MS = 60_000;

interface Track {
  readonly name: string;
  readonly pieces: readonly PieceKind[];
}

interface Result {
  readonly label: string;
  readonly perTrack: readonly { readonly track: Track; readonly samples: readonly Timings[] }[];
}

interface Timings {
  readonly rideMs: number;
  readonly ragdollMs: number;
  readonly readinessMarginMs: number;
  readonly holdPoseFallback: boolean;
  readonly holdPoseFallbackFrames: number;
}

interface DebugWindow {
  slideBuilder?: DebugState;
}

let interrupted = false;
let browser: Browser | undefined;

const out = (line = ''): void => {
  process.stdout.write(`${line}\n`);
};

const crashTime = (pieces: readonly PieceKind[]): number | undefined => {
  const nodes = buildTrackNodes(draftSpec({ pieces }));
  const ride = simulateRide(nodes);
  return needsRagdoll(ride) ? ride.time : undefined;
};

const pickTracks = (): Track[] => {
  const rng = createRng(SEED);
  const shapes = new Map<string, readonly PieceKind[]>();
  for (let attempt = 0; attempt < MAX_ATTEMPTS && shapes.size < TRACKS; attempt++) {
    const pieces = randomPieces(rng);
    if (crashTime(pieces) !== undefined) shapes.set(pieces.join(','), pieces);
  }
  if (shapes.size < TRACKS) throw new Error(`only ${String(shapes.size)} crash tracks found`);
  const tracks = [...shapes.values()].map((pieces, i) => ({ name: `seeded-${String(i + 1)}`, pieces }));
  if (crashTime(DEMO_TRACK.pieces) !== undefined) tracks.push({ name: 'demo', pieces: DEMO_TRACK.pieces });
  else out('DEMO_TRACK does not fly off, so it has no crash time and is not measured');

  const earliest = tracks.reduce((best, track) => {
    const time = crashTime(track.pieces);
    if (time === undefined) throw new Error(`${track.name} stopped crashing during track selection`);
    const bestTime = crashTime(best.pieces);
    if (bestTime === undefined) throw new Error(`${best.name} stopped crashing during track selection`);
    return time < bestTime ? track : best;
  });
  return tracks.map((track) => (track === earliest ? { ...track, name: 'earliest-crash' } : track));
};

const debugState = async (page: Page): Promise<DebugState> => {
  const state = await page.evaluate(() => (window as DebugWindow).slideBuilder);
  if (!state) throw new Error('window.slideBuilder is missing: not an e2e build');
  return state;
};

const waitFor = async (page: Page, expected: Partial<DebugState>): Promise<DebugState> => {
  await page.waitForFunction(
    (wanted) => {
      const state = (window as DebugWindow).slideBuilder;
      return state && Object.entries(wanted).every(([key, value]) => state[key as keyof DebugState] === value);
    },
    expected,
    { timeout: TIMEOUT_MS },
  );
  return debugState(page);
};

// a mouse click, because Playwright refuses to tap in a page attached over CDP (no hasTouch)
const click = (page: Page, x: number, y: number): Promise<void> => page.mouse.click(x, y);

const press = async (page: Page, id: ButtonId): Promise<void> => {
  const button = (await debugState(page)).buttons.find((b) => b.id === id);
  if (!button) throw new Error(`no ${id} button on screen`);
  await click(page, button.x + button.width / 2, button.y + button.height / 2);
};

const buildTrack = async (page: Page, { pieces }: Track): Promise<void> => {
  for (let count = (await debugState(page)).pieceCount; count > 0; count--) {
    await press(page, 'undo');
    await waitFor(page, { pieceCount: count - 1 });
  }
  for (const [i, piece] of pieces.entries()) {
    await press(page, piece);
    await waitFor(page, { pieceCount: i + 1 });
  }
  const built = (await debugState(page)).pieces;
  if (built.join() !== pieces.join()) throw new Error(`built ${built.join()} instead of ${pieces.join()}`);
};

const sample = async (page: Page): Promise<Timings> => {
  const rides = (await debugState(page)).rides + 1;
  await press(page, 'ride');
  await waitFor(page, { screen: 'playing', rides });
  await page.waitForFunction(
    () => {
      const state = (window as DebugWindow).slideBuilder;
      return (
        typeof state?.rideMs === 'number' &&
        typeof state.ragdollMs === 'number' &&
        typeof state.ragdollReadyAtMs === 'number' &&
        typeof state.crashFrameAtMs === 'number' &&
        typeof state.readinessMarginMs === 'number' &&
        typeof state.holdPoseFallback === 'boolean' &&
        typeof state.holdPoseFallbackFrames === 'number'
      );
    },
    undefined,
    { timeout: TIMEOUT_MS },
  );
  const state = await debugState(page);
  const { rideMs, ragdollMs, readinessMarginMs, holdPoseFallback, holdPoseFallbackFrames } = state;
  if (
    rideMs === undefined ||
    ragdollMs === undefined ||
    readinessMarginMs === undefined ||
    holdPoseFallback === undefined ||
    holdPoseFallbackFrames === undefined
  ) {
    throw new Error('the UI reported incomplete crash timing instrumentation');
  }
  await click(page, 400, 120);
  await waitFor(page, { screen: 'score', scoreReady: true });
  await press(page, 'build');
  await waitFor(page, { screen: 'build' });
  return { rideMs, ragdollMs, readinessMarginMs, holdPoseFallback, holdPoseFallbackFrames };
};

const measure = async (page: Page, label: string, tracks: readonly Track[]): Promise<Result> => {
  out(`Measuring ${label}`);
  await waitFor(page, { screen: 'build' });
  const perTrack = [];
  for (const track of tracks) {
    await buildTrack(page, track);
    const samples: Timings[] = [];
    for (let i = 0; i < REPEATS; i++) samples.push(await sample(page));
    perTrack.push({ track, samples });
  }
  return { label, perTrack };
};

const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

const report = (results: readonly Result[]): void => {
  const ms = (value: number): string => value.toFixed(1).padStart(8);
  const earliestTrack = results[0]?.perTrack.find(({ track }) => track.name === 'earliest-crash')?.track;
  if (!earliestTrack) throw new Error('the sample set does not contain its earliest-crash track');
  const earliestTime = crashTime(earliestTrack.pieces);
  if (earliestTime === undefined) throw new Error('the earliest-crash track does not fly off');
  out(
    `Earliest-crash track included in every sample set: ${earliestTrack.pieces.join(',')} (ride.time ${earliestTime.toFixed(3)} s)`,
  );
  out(
    'Timing definitions: ragdollMs is Planck compute duration inside the warmed worker; ragdollReadyAtMs is main-thread performance.now() when its response is received; crashFrameAtMs is main-thread performance.now() on the first update where playback elapsed reaches ride.time; readinessMarginMs = crashFrameAtMs - ragdollReadyAtMs (positive means ready before the crash frame). Timestamps and durations are milliseconds on monotonic clocks. holdPoseFallback is true if any frame at/after ride.time rendered before ragdoll readiness; holdPoseFallbackFrames counts those updates.',
  );
  for (const metric of ['rideMs', 'ragdollMs'] as const) {
    out();
    out(metric === 'ragdollMs' ? 'warmed-worker ragdollMs' : metric);
    out(
      `${'rate'.padEnd(24)} ${'n'.padStart(4)} ${'mean'.padStart(8)} ${'p95'.padStart(8)} ${'max'.padStart(8)}  (ms)`,
    );
    for (const { label, perTrack } of results) {
      const sorted = perTrack.flatMap((track) => track.samples.map((sample) => sample[metric])).sort((a, b) => a - b);
      const p95 = sorted[Math.round(0.95 * (sorted.length - 1))] ?? Number.NaN;
      const max = sorted.at(-1) ?? Number.NaN;
      out(`${label.padEnd(24)} ${String(sorted.length).padStart(4)} ${ms(mean(sorted))} ${ms(p95)} ${ms(max)}`);
    }
    const slowest = results.at(-1);
    if (!slowest) continue;
    out();
    out(`Per-track mean, ${slowest.label} (${metric}, ms)`);
    for (const { track, samples } of slowest.perTrack) {
      out(
        `  ${track.name.padEnd(10)} ${ms(mean(samples.map((sample) => sample[metric])))}  ${String(track.pieces.length).padStart(2)} pieces  ${track.pieces.join(',')}`,
      );
    }
  }

  out();
  out('readiness margin (ms)');
  out(`${'rate'.padEnd(24)} ${'n'.padStart(4)} ${'min'.padStart(8)} ${'p5'.padStart(8)}`);
  for (const { label, perTrack } of results) {
    const sorted = perTrack
      .flatMap((track) => track.samples.map((sample) => sample.readinessMarginMs))
      .sort((a, b) => a - b);
    const p5 = sorted[Math.round(0.05 * (sorted.length - 1))] ?? Number.NaN;
    out(`${label.padEnd(24)} ${String(sorted.length).padStart(4)} ${ms(sorted[0] ?? Number.NaN)} ${ms(p5)}`);
  }

  out();
  out('hold-pose fallback (rides)');
  out(
    `${'rate'.padEnd(24)} ${'held'.padStart(8)} ${'total'.padStart(8)} ${'rate'.padStart(8)} ${'frames'.padStart(8)}`,
  );
  for (const { label, perTrack } of results) {
    const samples = perTrack.flatMap((track) => track.samples);
    const held = samples.filter((sample) => sample.holdPoseFallback).length;
    const frames = samples.reduce((sum, sample) => sum + sample.holdPoseFallbackFrames, 0);
    const rate = samples.length === 0 ? Number.NaN : (held / samples.length) * 100;
    out(
      `${label.padEnd(24)} ${String(held).padStart(8)} ${String(samples.length).padStart(8)} ${`${rate.toFixed(1)}%`.padStart(8)} ${String(frames).padStart(8)}`,
    );
    for (const { track, samples: trackSamples } of perTrack) {
      for (const [index, sample] of trackSamples.entries()) {
        out(
          `  ${track.name.padEnd(16)} #${String(index + 1).padStart(2)} ragdollMs=${ms(sample.ragdollMs)} marginMs=${ms(sample.readinessMarginMs)} hold=${sample.holdPoseFallback ? 'yes' : 'no'} frames=${String(sample.holdPoseFallbackFrames)}`,
        );
      }
    }
  }
};

const run = (command: string, args: readonly string[], env = process.env, cwd = process.cwd()): void => {
  execFileSync(command, args, { stdio: 'inherit', env, cwd });
};

const viteBuild = (env: NodeJS.ProcessEnv, ...args: string[]): void => {
  run('pnpm', ['exec', 'vite', 'build', ...args], env);
};

const capSync = (env: NodeJS.ProcessEnv): void => {
  run('pnpm', ['exec', 'cap', 'sync', 'android'], env);
};

const installDebug = (env: NodeJS.ProcessEnv, ...args: string[]): void => {
  run('./gradlew', ['installDebug', ...args], env, 'android');
};

const desktop = async (tracks: readonly Track[], env: NodeJS.ProcessEnv): Promise<Result[]> => {
  viteBuild(env, '--mode', 'e2e');
  const server = await preview({ preview: { port: PORT, strictPort: true } });
  try {
    browser = await chromium.launch();
    const results = [];
    for (const rate of CPU_RATES) {
      const context = await browser.newContext(devices['Pixel 7 landscape']);
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate });
      await page.goto(`http://localhost:${String(PORT)}/`);
      results.push(await measure(page, `desktop Chromium ${String(rate)}x`, tracks));
      await context.close();
    }
    return results;
  } finally {
    await browser?.close();
    await server.close();
  }
};

const adb = (...args: string[]): string => execFileSync('adb', args, { encoding: 'utf8' }).trim();

const pickDevice = (): string => {
  const ready = adb('devices')
    .split('\n')
    .flatMap((line) => /^(\S+)\tdevice$/.exec(line)?.[1] ?? []);
  const wanted = process.env.ANDROID_SERIAL;
  if (wanted) {
    if (!ready.includes(wanted)) throw new Error(`ANDROID_SERIAL ${wanted} is not a ready device in adb devices`);
    return wanted;
  }
  const [serial, ...others] = ready;
  if (!serial) throw new Error('no ready device in adb devices');
  if (others.length > 0) throw new Error('several devices attached: set ANDROID_SERIAL');
  return serial;
};

const launch = (): void => {
  adb('shell', 'monkey', '-p', APP_ID, '-c', 'android.intent.category.LAUNCHER', '1');
};

const webViewSocket = async (): Promise<string> => {
  for (let attempt = 0; attempt < 60 && !interrupted; attempt++) {
    await sleep(500);
    // pidof and grep exit 1 while there is nothing to find yet
    const pid = adb('shell', `pidof ${APP_ID} || true`);
    const name = `webview_devtools_remote_${pid}`;
    if (
      pid &&
      adb('shell', 'cat /proc/net/unix')
        .split('\n')
        .some((line) => line.endsWith(`@${name}`))
    )
      return name;
  }
  throw new Error('no WebView devtools socket for the app');
};

const deviceLabel = (): string => {
  const emulator = adb('shell', 'getprop', 'ro.kernel.qemu') === '1' || adb('shell', 'getprop', 'ro.boot.qemu') === '1';
  return `${emulator ? 'emulator' : 'device'} ${adb('shell', 'getprop', 'ro.product.model')}`;
};

const device = async (tracks: readonly Track[], env: NodeJS.ProcessEnv): Promise<Result[]> => {
  const debugEnv = { ...env, SLIDE_WEBVIEW_DEBUG: '1' };
  let port: string | undefined;
  let installed = false;
  try {
    viteBuild(env, '--mode', 'e2e');
    capSync(debugEnv);
    installDebug(env);
    installed = true;
    launch();
    port = adb('forward', 'tcp:0', `localabstract:${await webViewSocket()}`);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
    const page = browser.contexts()[0]?.pages()[0];
    if (!page) throw new Error('the WebView has no page');
    return [await measure(page, deviceLabel(), tracks)];
  } catch (error) {
    // printed before restoring, so that a failing restore cannot hide it
    process.stderr.write(`Device run failed: ${String(error)}\n`);
    throw error;
  } finally {
    try {
      await browser?.close();
    } finally {
      restore(env, port, installed);
    }
  }
};

const removeForward = (port: string): void => {
  try {
    adb('forward', '--remove', `tcp:${port}`);
  } catch (error) {
    process.stderr.write(`could not remove the adb forward tcp:${port}: ${String(error)}\n`);
  }
};

const restore = (env: NodeJS.ProcessEnv, port: string | undefined, installed: boolean): void => {
  out('Restoring the normal build');
  try {
    viteBuild(env);
    capSync(env);
    if (port) removeForward(port);
    if (installed) {
      installDebug(env, '--init-script', '../scripts/non-debuggable.gradle');
      adb('shell', 'am', 'force-stop', APP_ID);
      out('Restored: the device has the normal build, WebView debugging off');
    } else {
      out('Restored dist/ and android/ only: no install from this run completed, so none was repeated on the device');
    }
  } catch (error) {
    process.stderr.write(
      `\n!!! RESTORE FAILED: the device and android/ may still hold the debuggable e2e build. Run "pnpm cap:sync", then "./gradlew installDebug --init-script ../scripts/non-debuggable.gradle" in android/, then "adb shell am force-stop ${APP_ID}".\n\n`,
    );
    throw error;
  }
};

const onDevice = process.argv.includes('--device');
const env = { ...process.env };
delete env.SLIDE_WEBVIEW_DEBUG;
if (onDevice) {
  // adb and Gradle both read it, so every step hits the same device
  env.ANDROID_SERIAL = process.env.ANDROID_SERIAL = pickDevice();
  // without a handler these would end the process before the finally block restores the device
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => {
      interrupted = true;
      void browser?.close();
    });
  }
}
const tracks = pickTracks();
const results = await (onDevice ? device(tracks, env) : desktop(tracks, env));
out();
out(
  `seed ${String(SEED)}, ${String(tracks.length)} crash tracks x ${String(REPEATS)} repeats; p95 = sorted[round(0.95 (n - 1))]`,
);
report(results);
