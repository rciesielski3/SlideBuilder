import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  freshProgress,
  impactOf,
  levelContext,
  needsRagdoll,
  rideDraft,
  SLOWMO_SPEED,
  SLOWMO_WINDOW,
  type playbackAt,
  type Progress,
} from '../../core';
import { themeOf } from '../../content/themes';
import { WORLDS } from '../../content/worlds';
import { RECORDED, recordedRun } from '../recordedRides';
import { STRINGS } from '../strings';
import { cartSpots, riderSpots, TEST_WORLD, testSession } from '../testFixtures';
import { ROLL_FADE_S } from '../rideSounds';
import { cartRestsAt } from '../utils/cart';
import { prepareRide } from '../utils/prepareRide';
import { firstTouchOf } from '../utils/firstTouch';
import { hudLayout, rewardLayout, type Button, type Rect } from '../utils/layout';
import { DRAW_ORDER, HELMET_TOP, riderRadius, type Figure, type Parts } from '../utils/riderPose';
import { TAP_SLOP_PX } from '../utils/tap';
import { INTRO_S, MIN_PLAYBACK_SCALE, type ViewTransform } from '../utils/view';
import { runRagdollTask, type RagdollWorkerRequest, type RagdollWorkerResponse } from '../workers/ragdollTask';
import { HINT_EVENT, RideScene, type SceneDeps } from './RideScene';

const publishState = vi.hoisted(() =>
  vi.fn<
    (state: {
      pieceCount: number;
      screen: string;
      scoreReady: boolean;
      rewardDialog?: { id: string; active: boolean };
      worldDialog?: { id: string; active: boolean };
      outcome?: string;
      dismount?: { result: string; impactSpeed: number };
      rideMs?: number;
      ragdollFrames?: number;
      ragdollMs?: number;
      ragdollReadyAtMs?: number;
      crashFrameAtMs?: number;
      readinessMarginMs?: number;
      holdPoseFallback?: boolean;
      holdPoseFallbackFrames?: number;
      buttons: readonly Button[];
    }) => void
  >(),
);

const playbackSpy = vi.hoisted(() => vi.fn<typeof playbackAt>());
vi.mock('../../core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core')>();
  playbackSpy.mockImplementation(actual.playbackAt);
  return { ...actual, playbackAt: playbackSpy };
});

const insets = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
const riders = vi.hoisted(
  () =>
    [] as {
      look?: unknown;
      draw: ReturnType<typeof vi.fn>;
      setCart: ReturnType<typeof vi.fn>;
      destroy: ReturnType<typeof vi.fn>;
      setLook: ReturnType<typeof vi.fn>;
    }[],
);
const draw = vi.hoisted(() => ({
  drawButtons:
    vi.fn<
      (gfx: unknown, buttons: unknown, look: { pressed: string | undefined; isDimmed: (id: string) => boolean }) => void
    >(),
  drawCard: vi.fn(),
  drawConfirm: vi.fn(),
  drawCountPill: vi.fn(),
  drawGoalPills: vi.fn(),
  drawStrips: vi.fn(),
}));
const written = vi.hoisted(() => new Set<{ text: string; resolution?: number }>());
const CRASH_PIECES = ['curve-down', 'curve-down', 'curve-down', 'curve-down'] as const;
const FELL_PIECES = ['straight', 'straight', 'straight', 'straight', 'curve-down', 'straight'] as const;

vi.mock('../debugState', () => ({
  publishState,
  logRideTime: vi.fn(),
  logRagdollTime: vi.fn(),
  logRagdollWorkerError: vi.fn(),
}));
vi.mock('../rider', () => ({
  Rider: class {
    draw = vi.fn();
    setCart = vi.fn();
    destroy = vi.fn();
    look: unknown;
    setLook = vi.fn((look: unknown) => {
      this.look = look;
    });
    constructor(_scene: unknown, look: unknown) {
      this.look = look;
      riders.push(this);
    }
  },
}));
const gauges = vi.hoisted(
  () => [] as { shown: number | undefined; area: unknown; destroy: ReturnType<typeof vi.fn> }[],
);
vi.mock('../gauge', () => ({
  Gauge: class {
    shown: number | undefined;
    area: unknown;
    destroy = vi.fn();
    constructor() {
      gauges.push(this);
    }
    update(kmh: number | undefined, area: unknown): void {
      this.shown = kmh;
      this.area = area;
    }
  },
}));
const motions = vi.hoisted(() => ({ built: vi.fn() }));
vi.mock('../utils/riderPose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/riderPose')>();
  return {
    ...actual,
    rideMotion: (ride: Parameters<typeof actual.rideMotion>[0]): ReturnType<typeof actual.rideMotion> => {
      motions.built(ride);
      return actual.rideMotion(ride);
    },
  };
});
const cameraClocks = vi.hoisted(() => [] as (number | undefined)[]);
vi.mock('../utils/view', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/view')>();
  return {
    ...actual,
    playbackCamera: (): ReturnType<typeof actual.playbackCamera> => {
      const camera = actual.playbackCamera();
      return (run, screen, insets, focus, at) => {
        cameraClocks.push(at);
        return camera(run, screen, insets, focus, at);
      };
    },
  };
});
const backdrops = vi.hoisted(() => [] as { draw: ReturnType<typeof vi.fn> }[]);
vi.mock('../backdrop', () => ({
  Backdrop: class {
    draw = vi.fn();
    destroy = vi.fn();
    constructor() {
      backdrops.push(this);
    }
  },
}));
const effects = vi.hoisted(() => ({
  frames: [] as ({ ride: { time: number }; crash?: unknown; clock: number; reducedMotion: boolean } | undefined)[],
  destroyed: 0,
}));
vi.mock('../rideEffects', () => ({
  RideEffects: class {
    warm = vi.fn();
    update(frame: (typeof effects.frames)[number]): void {
      effects.frames.push(frame);
    }
    destroy(): void {
      effects.destroyed += 1;
    }
  },
}));
vi.mock('../drawHud', () => draw);
const sheets = vi.hoisted(
  () =>
    [] as {
      name: string;
      visible: boolean;
      crop: unknown;
      bake: ReturnType<typeof vi.fn>;
      destroy: ReturnType<typeof vi.fn>;
    }[],
);
vi.mock('../sheet', () => ({
  Sheet: class {
    visible = false;
    crop: unknown = undefined;
    bake = vi.fn((_entries: unknown, crop?: unknown) => {
      this.visible = true;
      this.crop = crop;
    });
    hide = vi.fn(() => {
      this.visible = false;
    });
    destroy = vi.fn();
    constructor(
      _scene: unknown,
      readonly name: string,
    ) {
      sheets.push(this);
    }
  },
}));
const chips = vi.hoisted(() => [] as { visible: boolean; area: unknown }[]);
const replayBars = vi.hoisted(() => [] as { visible: boolean; destroyed: boolean; warmed: number }[]);
vi.mock('../replayBars', () => ({
  ReplayBars: class {
    visible = false;
    destroyed = false;
    warmed = 0;
    constructor() {
      replayBars.push(this);
    }
    warm(): void {
      this.warmed += 1;
    }
    update(visible: boolean): void {
      this.visible = visible;
    }
    destroy(): void {
      this.destroyed = true;
    }
  },
}));
const rewardWindows = vi.hoisted(
  () => [] as { view: { name: string } | undefined; destroyed: boolean; updates: number }[],
);
vi.mock('../rewardDialog', () => ({
  RewardDialog: class {
    view: { name: string } | undefined;
    destroyed = false;
    updates = 0;
    constructor() {
      rewardWindows.push(this);
    }
    update(view: { name: string } | undefined): void {
      this.view = view;
      this.updates += 1;
    }
    destroy(): void {
      this.destroyed = true;
    }
  },
}));
vi.mock('../skipChip', () => ({
  SkipChip: class {
    visible = false;
    area: unknown;
    destroy = vi.fn();
    constructor() {
      chips.push(this);
    }
    update(visible: boolean, area: unknown): void {
      this.visible = visible;
      this.area = area;
    }
  },
}));
vi.mock('../../platform/safeArea', () => ({
  readSafeArea: (): object => ({ ...insets }),
}));
vi.mock('phaser', () => {
  type Listener = (...args: unknown[]) => void;
  class EventEmitter {
    private readonly listeners = new Map<string, Set<Listener>>();
    on(name: string, listener: Listener): void {
      this.listeners.set(name, (this.listeners.get(name) ?? new Set()).add(listener));
    }
    once(name: string, listener: Listener): void {
      this.on(name, listener);
    }
    off(name: string, listener: Listener): void {
      this.listeners.get(name)?.delete(listener);
    }
    emit(name: string, ...args: unknown[]): void {
      this.listeners.get(name)?.forEach((listener) => {
        listener(...args);
      });
    }
    listenerCount(name: string): number {
      return this.listeners.get(name)?.size ?? 0;
    }
  }
  const createText = (_x: number, _y: number, _text: string, style?: { resolution?: number }): object => {
    const text = {
      text: '',
      resolution: style?.resolution,
      width: 80,
      setOrigin: (): object => text,
      setStroke: (): object => text,
      setText: (value: string): object => {
        text.text = value;
        return text;
      },
      setWordWrapWidth: (): object => text,
      setFontSize: (): object => text,
      setDepth: (): object => text,
      setColor: (): object => text,
      setPosition: (): object => text,
    };
    written.add(text);
    return text;
  };
  const timer = { remove: vi.fn() };
  class Scene {
    readonly events = new EventEmitter();
    readonly input = new EventEmitter();
    readonly scale = Object.assign(new EventEmitter(), { width: 844, height: 390, zoom: 1 });
    readonly cameraCalls: unknown[][] = [];
    readonly cameras = {
      main: {
        setOrigin: (...args: unknown[]): object => {
          this.cameraCalls.push(['origin', ...args]);
          return this.cameras.main;
        },
        setZoom: (...args: unknown[]): object => {
          this.cameraCalls.push(['zoom', ...args]);
          return this.cameras.main;
        },
      },
    };
    readonly game = { events: new EventEmitter(), renderer: new EventEmitter(), loop: { frame: 0 } };
    readonly add = { text: createText };
    readonly make = { graphics: (): object => ({ clear: vi.fn(), destroy: vi.fn() }) };
    readonly time = { delayedCall: (): typeof timer => timer };
    readonly timer = timer;
  }
  return {
    Scene,
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } },
  };
});

class TestWorker {
  static instance: TestWorker | undefined;
  static autoReply = true;
  static created = 0;
  readonly requests: RagdollWorkerRequest[] = [];
  onmessage: ((this: Worker, event: MessageEvent<RagdollWorkerResponse>) => void) | null = null;
  onerror: ((this: AbstractWorker, event: ErrorEvent) => void) | null = null;
  onmessageerror: ((this: Worker, event: MessageEvent) => void) | null = null;

  constructor() {
    TestWorker.instance = this;
    TestWorker.created += 1;
    queueMicrotask(() => {
      this.respond({ type: 'ready' });
    });
  }

  postMessage(request: RagdollWorkerRequest): void {
    this.requests.push(request);
    if (!TestWorker.autoReply) return;
    queueMicrotask(() => {
      this.respond({
        type: 'result',
        requestId: request.requestId,
        crash: runRagdollTask(request),
        computeMs: 8,
      });
    });
  }

  respond(data: RagdollWorkerResponse): void {
    const handler = this.onmessage;
    if (handler) Reflect.apply(handler, this, [{ data } as MessageEvent<RagdollWorkerResponse>]);
  }

  readonly terminate = vi.fn();
}

interface Emitter {
  emit: (name: string, ...args: unknown[]) => void;
  listenerCount: (name: string) => number;
}

interface FakeScene {
  create: () => void;
  handleBack: () => boolean;
  update: (time: number, deltaMs: number) => void;
  events: Emitter;
  input: Emitter;
  scale: Emitter & { width: number; height: number; zoom: number };
  cameraCalls: unknown[][];
  game: { events: Emitter; renderer: Emitter; loop: { frame: number } };
  timer: { remove: () => void };
}

const save = vi.fn<(progress: Progress) => Promise<void>>(() => Promise.resolve());

const start = (deps: Partial<SceneDeps> = {}, scale: Partial<FakeScene['scale']> = {}): FakeScene => {
  const scene = new RideScene({
    worlds: [TEST_WORLD],
    progress: freshProgress(),
    save,
    ...deps,
  }) as unknown as FakeScene;
  Object.assign(scene.scale, scale);
  scene.create();
  return scene;
};

const skip = (scene: FakeScene): void => {
  scene.input.emit('pointerup', { x: 1, y: 1, wasCanceled: false, getDistance: () => 0 });
};

const pointer = (id: string, wasCanceled = false): object => {
  const button = publishState.mock.lastCall?.[0].buttons.find((b) => b.id === id);
  if (!button) throw new Error(`no ${id} button`);
  return { x: button.x, y: button.y, wasCanceled, getDistance: () => 0 };
};

// Phaser runs update, renders, and only then counts the frame
const frame = (scene: FakeScene): void => {
  scene.update(0, 16);
  scene.game.loop.frame += 1;
};

const tap = (scene: FakeScene, ...ids: readonly string[]): void => {
  for (const id of ids) {
    scene.input.emit('pointerup', pointer(id));
    if (id === 'ride') {
      frame(scene);
      frame(scene);
    }
  }
};

const pressed = (): string | undefined => draw.drawButtons.mock.lastCall?.[2].pressed;
const onScreen = (): string[] => [...written].map((t) => t.text).filter(Boolean);

beforeEach(() => {
  vi.stubGlobal('Worker', TestWorker);
  vi.clearAllMocks();
  written.clear();
  cameraClocks.length = 0;
  effects.frames.length = 0;
  effects.destroyed = 0;
  TestWorker.instance = undefined;
  TestWorker.autoReply = true;
  TestWorker.created = 0;
  Object.assign(insets, { top: 0, right: 0, bottom: 0, left: 0 });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const published = (): readonly Button[] => publishState.mock.lastCall?.[0].buttons ?? [];
const screens = (): string[] => publishState.mock.calls.map(([state]) => state.screen);
const dimmed = (): boolean[] => ['ride', 'undo'].map((id) => draw.drawButtons.mock.lastCall?.[2].isDimmed(id) ?? false);

describe('RideScene', () => {
  it('leaves no listeners or timers behind on shutdown', () => {
    const scene = start();
    const listeners = (): number[] => [
      scene.input.listenerCount('pointerdown'),
      scene.input.listenerCount('pointerup'),
      scene.input.listenerCount('pointerupoutside'),
      scene.scale.listenerCount('resize'),
      scene.game.events.listenerCount(HINT_EVENT),
      scene.game.renderer.listenerCount('restorewebgl'),
    ];
    scene.game.events.emit(HINT_EVENT, 'hint', 100);
    expect(listeners()).toEqual([1, 1, 1, 1, 1, 1]);
    scene.events.emit('shutdown');
    expect(listeners()).toEqual([0, 0, 0, 0, 0, 0]);
    expect(scene.timer.remove).toHaveBeenCalled();
    expect(sheets.slice(-2).map((sheet) => sheet.destroy.mock.calls.length)).toEqual([1, 1]);
  });

  const hudBakes = (): number => sheets.filter((sheet) => sheet.name === 'hud').at(-1)?.bake.mock.calls.length ?? 0;

  const gauge = (): (typeof gauges)[number] | undefined => gauges.at(-1);

  it('bakes the HUD once per change and not on the frames of a ride, while the speed still counts', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    frame(scene);
    const before = hudBakes();
    const speeds = new Set<number | undefined>();
    for (let i = 0; i < 10; i += 1) {
      frame(scene);
      speeds.add(gauge()?.shown);
    }
    expect(hudBakes()).toBe(before);
    expect(speeds.size).toBeGreaterThan(1);
  });

  const sheetNamed = (name: string): (typeof sheets)[number] | undefined =>
    sheets.filter((sheet) => sheet.name === name).at(-1);

  it('shows the modal sheet only with the trash dialog or the result, never while building or riding', () => {
    const scene = start();
    expect(sheetNamed('modal')?.visible).toBe(false);
    tap(scene, 'straight', 'straight', 'straight', 'clear');
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ confirmingClear: true }));
    expect(sheetNamed('modal')?.visible).toBe(true);
    tap(scene, 'cancel');
    expect(sheetNamed('modal')?.visible).toBe(false);
    tap(scene, 'ride');
    expect(sheetNamed('modal')?.visible).toBe(false);
    skip(scene);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'score' }));
    expect(sheetNamed('modal')?.visible).toBe(true);
  });

  it('crops the HUD sheet to the goal pills while riding, shows it whole while building and hides it on the result', () => {
    const scene = start();
    const layout = hudLayout({ width: 844, height: 390 }, insets);
    expect(sheetNamed('hud')?.crop).toBeUndefined();
    tap(scene, 'straight', 'ride');
    const crop = sheetNamed('hud')?.crop as Rect | undefined;
    expect(crop).toBeDefined();
    expect(crop?.x).toBeLessThanOrEqual(layout.rideGoals.x);
    expect(crop?.y).toBeLessThanOrEqual(layout.rideGoals.y);
    expect(crop?.height).toBeLessThan(layout.topBar.height);
    expect(crop?.width).toBeLessThan(layout.rideGoals.width);
    skip(scene);
    expect(sheetNamed('hud')?.visible).toBe(false);
    for (let i = 0; i < 40; i += 1) frame(scene);
    tap(scene, 'build');
    expect(sheetNamed('hud')?.crop).toBeUndefined();
    expect(sheetNamed('hud')?.visible).toBe(true);
  });

  it('shows the skip chip in the bottom right corner on every ride phase and nowhere else', () => {
    const scene = start();
    const layout = hudLayout({ width: 844, height: 390 }, insets);
    const chip = (): (typeof chips)[number] | undefined => chips.at(-1);
    expect(chip()?.visible).toBe(false);
    tap(scene, 'straight', 'ride');
    expect(chip()).toMatchObject({ visible: true, area: layout.skip });
    for (let i = 0; i < 20; i += 1) frame(scene);
    expect(chip()?.visible).toBe(true);
    skip(scene);
    expect(chip()?.visible).toBe(false);
  });

  it('keeps the skip chip through the slow motion of a fall, publishes no button for it and lets a tap on it skip', async () => {
    const draft = rideDraft({ pieces: [...FELL_PIECES] });
    if (!draft) throw new Error('expected a ride draft');
    const scene = start();
    const layout = hudLayout({ width: 844, height: 390 }, insets);
    tap(scene, ...FELL_PIECES, 'ride');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    let slowMotionFrames = 0;
    const screenNow = (): string | undefined => publishState.mock.lastCall?.[0].screen;
    for (let i = 0; i < 400 && screenNow() === 'playing'; i += 1) {
      scene.update(0, 50);
      if (screenNow() !== 'playing') break;
      expect(chips.at(-1)?.visible).toBe(true);
      expect(published()).toEqual([]);
      if ((lastFrame()?.clock ?? 0) > draft.ride.time) slowMotionFrames += 1;
    }
    expect(slowMotionFrames).toBeGreaterThan(2);
    const centre = { x: layout.skip.x + layout.skip.width / 2, y: layout.skip.y + layout.skip.height / 2 };
    scene.input.emit('pointerup', { ...centre, wasCanceled: false, getDistance: () => 0 });
    expect(publishState.mock.lastCall?.[0].screen).toBe('score');
    expect(chips.at(-1)?.visible).toBe(false);
  });

  describe('replay of a fall', () => {
    const fall = async (): Promise<{ scene: FakeScene; time: number }> => {
      const draft = rideDraft({ pieces: [...FELL_PIECES] });
      if (!draft) throw new Error('expected a ride draft');
      const scene = start();
      tap(scene, ...FELL_PIECES, 'ride');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      return { scene, time: draft.ride.time };
    };
    const bars = (): { visible: boolean; destroyed: boolean; warmed: number } | undefined => replayBars.at(-1);
    const pillsDrawn = (): number => {
      const goals = draw.drawGoalPills.mock.lastCall?.[1] as readonly unknown[] | undefined;
      return goals?.length ?? 0;
    };

    it('shows the bars only through the slow motion, then the score with no bars', async () => {
      const { scene, time } = await fall();
      expect(bars()?.visible).toBe(false);
      const seen: boolean[] = [];
      for (let i = 0; i < 400 && publishState.mock.lastCall?.[0].screen === 'playing'; i += 1) {
        scene.update(0, 50);
        const clock = lastFrame()?.clock ?? 0;
        if (clock > time) seen.push(bars()?.visible ?? false);
      }
      expect(seen[0]).toBe(false);
      expect(seen).toContain(true);
      expect(publishState.mock.lastCall?.[0].screen).toBe('score');
      expect(bars()?.visible).toBe(false);
    });

    it('hides the goal pills while the bars are up and shows them again on a ride that does not replay', async () => {
      const { scene, time } = await fall();
      scene.update(0, (time - 0.1) * 1000);
      expect(pillsDrawn()).toBeGreaterThan(0);
      let replayed = false;
      for (let i = 0; i < 400 && publishState.mock.lastCall?.[0].screen === 'playing'; i += 1) {
        scene.update(0, 50);
        if (bars()?.visible) {
          replayed = true;
          expect(pillsDrawn()).toBe(0);
        }
      }
      expect(replayed).toBe(true);
    });

    it('plays the replay for the window over the speed, drops the speedometer and keeps the skip chip', async () => {
      const { scene } = await fall();
      const step = 0.05;
      let visibleFrames = 0;
      for (let i = 0; i < 400 && publishState.mock.lastCall?.[0].screen === 'playing'; i += 1) {
        scene.update(0, step * 1000);
        if (bars()?.visible) {
          visibleFrames += 1;
          expect(gauges.at(-1)?.shown).toBeUndefined();
          expect(chips.at(-1)?.visible).toBe(true);
        }
      }
      expect(visibleFrames * step).toBeGreaterThan(SLOWMO_WINDOW / SLOWMO_SPEED - 0.15);
      expect(visibleFrames * step).toBeLessThan(SLOWMO_WINDOW / SLOWMO_SPEED + 0.15);
    });

    it('shows no bars when the ragdoll never arrives', async () => {
      TestWorker.autoReply = false;
      const scene = start();
      tap(scene, ...FELL_PIECES, 'ride');
      await Promise.resolve();
      await Promise.resolve();
      for (let i = 0; i < 400 && publishState.mock.lastCall?.[0].screen === 'playing'; i += 1) {
        scene.update(0, 50);
        expect(bars()?.visible).toBe(false);
      }
      const worker = TestWorker.instance;
      const request = worker?.requests[0];
      if (!worker || !request) throw new Error('expected a request');
      worker.respond({ type: 'error', requestId: request.requestId, message: 'boom' });
      await Promise.resolve();
      await Promise.resolve();
      scene.update(0, 30000);
      expect(publishState.mock.lastCall?.[0].screen).toBe('score');
      expect(bars()?.visible).toBe(false);
    });

    it('lets a tap anywhere skip the replay', async () => {
      const { scene, time } = await fall();
      for (let i = 0; i < 400 && !bars()?.visible; i += 1) scene.update(0, 50);
      expect(bars()?.visible).toBe(true);
      expect(lastFrame()?.clock).toBeGreaterThan(time);
      skip(scene);
      expect(publishState.mock.lastCall?.[0].screen).toBe('score');
      expect(bars()?.visible).toBe(false);
    });

    it('warms the bars when a ride that falls starts, and not for a ride that does not', async () => {
      await fall();
      expect(bars()?.warmed).toBe(1);
      const scene = start();
      tap(scene, 'straight', 'ride');
      expect(bars()?.warmed).toBe(0);
    });

    it('never shows bars on a landed finish', () => {
      const scene = start();
      tap(scene, 'straight', 'ride');
      for (let i = 0; i < 200 && publishState.mock.lastCall?.[0].screen === 'playing'; i += 1) {
        scene.update(0, 50);
        expect(bars()?.visible).toBe(false);
      }
    });

    it('frees the bars with the scene', () => {
      const scene = start();
      scene.events.emit('shutdown');
      expect(bars()?.destroyed).toBe(true);
    });
  });

  it('lights no goal star before the ride ends and lights the earned one only after it, baking once for it', () => {
    const draft = rideDraft({ pieces: ['straight'] });
    if (!draft) throw new Error('expected a ride draft');
    const scene = start();
    const earned = (): boolean[] | undefined =>
      (draw.drawGoalPills.mock.lastCall?.[2] as { earned: boolean }[] | undefined)?.map((g) => g.earned);
    tap(scene, 'straight', 'ride');
    scene.update(0, (draft.ride.time - 0.1) * 1000);
    expect(earned()).toEqual([false, false, false]);
    const before = hudBakes();
    scene.update(0, 20);
    expect(hudBakes()).toBe(before);
    scene.update(0, 150);
    expect(earned()).toEqual([true, false, false]);
    expect(hudBakes()).toBe(before + 1);
    scene.update(0, 20);
    expect(hudBakes()).toBe(before + 1);
  });

  it('starts the ride on the frame the builder last saw and settles into the camera within half a second', () => {
    const scene = start();
    const drawn = (): ViewTransform => backdrops.at(-1)?.draw.mock.lastCall?.[1] as ViewTransform;
    const probe = { x: 3, y: 1 };
    tap(scene, 'straight', 'straight', 'straight');
    scene.update(0, 16);
    const built = { at: drawn().toScreen(probe), scale: drawn().scale };
    tap(scene, 'ride');
    scene.update(0, 1);
    const first = drawn().toScreen(probe);
    expect(Math.hypot(first.x - built.at.x, first.y - built.at.y)).toBeLessThan(1);
    expect(drawn().scale).toBeCloseTo(built.scale, 2);
    scene.update(0, 600);
    const settled = drawn().toScreen(probe);
    expect(Math.hypot(settled.x - built.at.x, settled.y - built.at.y)).toBeGreaterThan(20);
  });

  it('paints the track at the camera zoom for the whole intro and at the view zoom afterwards', () => {
    const scene = start();
    const paintScale = (): unknown => backdrops.at(-1)?.draw.mock.lastCall?.[5];
    const viewScale = (): number => (backdrops.at(-1)?.draw.mock.lastCall?.[1] as ViewTransform).scale;
    tap(scene, 'straight', 'straight', 'straight');
    scene.update(0, 16);
    expect(paintScale()).toBeUndefined();
    tap(scene, 'ride');
    scene.update(0, 1);
    const target = paintScale();
    expect(target).toEqual(expect.any(Number));
    scene.update(0, (INTRO_S * 1000) / 2);
    expect(paintScale()).toBe(target);
    scene.update(0, INTRO_S * 1000);
    expect(paintScale()).toBeUndefined();
    expect(viewScale()).toBe(target);
  });

  it('hands the effects the ragdoll once the worker has answered', async () => {
    const scene = start();
    tap(scene, ...FELL_PIECES, 'ride');
    expect(effects.frames.at(-1)?.crash).toBeUndefined();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    scene.update(0, 16);
    expect(effects.frames.at(-1)?.crash).toBeDefined();
  });

  it('bakes the HUD again after a lost WebGL context', () => {
    const scene = start();
    const before = hudBakes();
    scene.game.renderer.emit('restorewebgl');
    expect(hudBakes()).toBe(before + 1);
  });

  it('draws the goal pills, the piece counter and Back while building', () => {
    start();
    expect(draw.drawGoalPills).toHaveBeenCalled();
    expect(draw.drawCountPill).toHaveBeenCalled();
    expect(draw.drawButtons.mock.lastCall?.[1]).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'back' })]),
    );
  });

  it('gives the piece icons and the counter the whole track look of the world theme', () => {
    start({ worlds: [{ ...TEST_WORLD, theme: 'rainbow' }] });
    expect(draw.drawCountPill.mock.lastCall?.[3]).toBe(themeOf('rainbow'));
    expect(draw.drawButtons.mock.lastCall?.[2]).toHaveProperty('track', themeOf('rainbow'));
  });

  it('plays the ride back with the gravity of its world', () => {
    const scene = start({ worlds: [{ ...TEST_WORLD, physics: { gravityScale: 0.5 } }] });
    tap(scene, 'straight', 'straight', 'ride');
    playbackSpy.mockClear();
    frame(scene);
    expect(playbackSpy.mock.calls.length).toBeGreaterThan(0);
    const gravity = levelContext({ ...TEST_WORLD, physics: { gravityScale: 0.5 } }, testSession().level).params.gravity;
    expect(new Set(playbackSpy.mock.calls.map((call) => call[3]))).toEqual(new Set([gravity]));
  });

  it('leaves the level from the Back button exactly like Android back', () => {
    const onExitLevel = vi.fn();
    const scene = start({ onExitLevel });
    tap(scene, 'straight', 'back');
    expect(onExitLevel).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it('hands the backdrop the same node list on repeated renders until the piece list changes', () => {
    const scene = start();
    const drawn = (): unknown => backdrops.at(-1)?.draw.mock.lastCall?.[2];
    const rerender = (): void => {
      scene.input.emit('pointerdown', pointer('straight'));
      scene.input.emit('pointerupoutside', pointer('straight'));
    };
    tap(scene, 'straight');
    const first = drawn();
    const callsBefore = backdrops.at(-1)?.draw.mock.calls.length ?? 0;
    rerender();
    rerender();
    expect(backdrops.at(-1)?.draw.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(drawn()).toBe(first);
    tap(scene, 'curve-down');
    expect(drawn()).not.toBe(first);
    const second = drawn();
    rerender();
    expect(drawn()).toBe(second);
  });

  it('looks the theme up once per session, not once per frame', () => {
    let reads = 0;
    const world = {
      ...TEST_WORLD,
      get theme(): typeof TEST_WORLD.theme {
        reads += 1;
        return 'playground';
      },
    };
    const scene = start({ worlds: [world] });
    tap(scene, 'straight', 'straight', 'straight', 'straight', 'ride');
    const drawsBefore = backdrops.at(-1)?.draw.mock.calls.length ?? 0;
    const readsBefore = reads;
    for (let i = 0; i < 5; i += 1) frame(scene);
    expect(backdrops.at(-1)?.draw.mock.calls.length).toBe(drawsBefore + 5);
    expect(reads).toBe(readsBefore);
  });

  it('keeps the camera clock running from the ride onto the result, so a skip does not snap the frame', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    scene.update(0, 300);
    const ridden = cameraClocks.at(-1) ?? Number.NaN;
    expect(ridden).toBeGreaterThan(0);
    skip(scene);
    expect(cameraClocks.at(-1)).toBe(ridden);
  });

  it('drops the cached track nodes and theme on shutdown', () => {
    const scene = start();
    tap(scene, 'straight');
    const cached = (): unknown[] => [Reflect.get(scene, 'drafted'), Reflect.get(scene, 'themed')];
    expect(cached().every((entry) => entry !== undefined)).toBe(true);
    scene.events.emit('shutdown');
    expect(cached()).toEqual([undefined, undefined]);
  });

  it('terminates an in-flight ragdoll worker on shutdown', () => {
    TestWorker.autoReply = false;
    const scene = start();
    tap(scene, ...CRASH_PIECES, 'ride');
    const worker = TestWorker.instance;
    expect(worker).toBeDefined();

    scene.events.emit('shutdown');

    expect(worker?.terminate).toHaveBeenCalledOnce();
  });

  it('reuses the worker across rides and ignores responses from superseded request IDs', async () => {
    TestWorker.autoReply = false;
    const scene = start();
    tap(scene, ...CRASH_PIECES, 'ride');
    const worker = TestWorker.instance;
    if (!worker) throw new Error('expected a worker');
    await Promise.resolve();
    const firstRequest = worker.requests[0];
    if (!firstRequest) throw new Error('expected the first ragdoll request');

    scene.input.emit('pointerup', { x: 400, y: 200, wasCanceled: false, getDistance: () => 0 });
    scene.update(0, 1000);
    expect(publishState.mock.lastCall?.[0].screen).toBe('score');
    expect(publishState.mock.lastCall?.[0].scoreReady).toBe(true);
    tap(scene, 'build');
    tap(scene, 'ride');
    const secondRequest = worker.requests[1];
    if (!secondRequest) throw new Error('expected the second ride ragdoll request');
    expect(secondRequest.requestId).toBeGreaterThan(firstRequest.requestId);

    worker.respond({
      type: 'result',
      requestId: firstRequest.requestId,
      crash: runRagdollTask(firstRequest),
      computeMs: 12,
    });
    await Promise.resolve();
    expect(publishState.mock.lastCall?.[0].ragdollMs).toBeUndefined();

    worker.respond({
      type: 'result',
      requestId: secondRequest.requestId,
      crash: runRagdollTask(secondRequest),
      computeMs: 14,
    });
    await Promise.resolve();
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'playing', ragdollMs: 14 });
    expect(TestWorker.created).toBe(1);
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it('keeps an in-flight worker alive when returning to build and terminates it on shutdown', async () => {
    TestWorker.autoReply = false;
    const scene = start();
    tap(scene, ...CRASH_PIECES, 'ride');
    const worker = TestWorker.instance;
    if (!worker) throw new Error('expected a worker');
    await Promise.resolve();
    const request = worker.requests[0];
    if (!request) throw new Error('expected a ragdoll request');

    scene.input.emit('pointerup', { x: 400, y: 200, wasCanceled: false, getDistance: () => 0 });
    scene.update(0, 1000);
    tap(scene, 'build');

    expect(worker.terminate).not.toHaveBeenCalled();
    worker.respond({
      type: 'result',
      requestId: request.requestId,
      crash: runRagdollTask(request),
      computeMs: 10,
    });
    await Promise.resolve();
    expect(publishState.mock.lastCall?.[0].screen).toBe('build');
    expect(worker.terminate).not.toHaveBeenCalled();

    scene.events.emit('shutdown');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it.each([
    ['publishes', 'flew off', CRASH_PIECES, true],
    ['publishes no', 'finished', ['straight'], false],
  ] as const)('%s crash time for a ride that %s', (_verb, _outcome, pieces, crashed) => {
    const scene = start();
    tap(scene, ...pieces, 'ride');
    const published = publishState.mock.lastCall?.[0];
    expect(published).toMatchObject({ screen: 'playing', outcome: crashed ? 'flew-off' : 'finished' });
    expect(published && 'rideMs' in published).toBe(true);
    expect(published && 'ragdollMs' in published).toBe(false);
  });

  const lastFrame = (): (typeof effects.frames)[number] => effects.frames.at(-1);

  it('runs the effects on the ride clock and hides them on the build screen', () => {
    const scene = start();
    frame(scene);
    expect(lastFrame()).toBeUndefined();
    tap(scene, 'straight', 'ride');
    scene.update(0, 500);
    expect(lastFrame()?.clock).toBeGreaterThan(0);
    scene.update(0, 30000);
    scene.update(0, 1000);
    tap(scene, 'build');
    scene.update(0, 16);
    expect(lastFrame()).toBeUndefined();
  });

  it('keeps the effects running on the result of a landed finish without delaying it', () => {
    const draft = rideDraft({ pieces: ['straight'] });
    if (!draft) throw new Error('expected a ride draft');
    const scene = start();
    tap(scene, 'straight', 'ride');
    scene.update(0, (draft.ride.time + 0.9) * 1000);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'score' });
    const at = lastFrame()?.clock ?? 0;
    scene.update(0, 300);
    expect(lastFrame()?.clock).toBeCloseTo(at + 0.3, 5);
  });

  it('plays the finish once on the result of a ride skipped part way, not the ride again', () => {
    const scene = start();
    tap(scene, 'straight', 'straight', 'straight', 'ride');
    const time = lastFrame()?.ride.time ?? 0;
    scene.update(0, time * 0.2 * 1000);
    expect(lastFrame()?.clock).toBeLessThan(time * 0.5);
    skip(scene);
    scene.update(0, 16);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'score' });
    expect(lastFrame()?.clock).toBeGreaterThanOrEqual(time);
    const at = lastFrame()?.clock ?? 0;
    scene.update(0, 300);
    expect(lastFrame()?.clock).toBeCloseTo(at + 0.3, 5);
  });

  it('restarts the effect clock for the next ride', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    scene.update(0, 30000);
    scene.update(0, 1000);
    tap(scene, 'build');
    tap(scene, 'ride');
    expect(lastFrame()?.clock).toBeLessThan(0.1);
  });

  it.each([true, false])('tells the effects when reduced motion is %s', (reduced) => {
    const scene = start({ reducedMotion: () => reduced });
    tap(scene, 'straight', 'ride');
    expect(lastFrame()?.reducedMotion).toBe(reduced);
  });

  it('releases the effects with the scene', () => {
    const scene = start();
    scene.events.emit('shutdown');
    expect(effects.destroyed).toBe(1);
  });

  it('publishes a landed dismount for a rider that leaves the track end', () => {
    const draft = rideDraft({ pieces: ['straight'] });
    if (!draft?.ride.dismount) throw new Error('expected a dismount');
    expect(draft.ride.dismount.result).toBe('landed');
    const scene = start();
    tap(scene, 'straight', 'ride');
    scene.update(0, (draft.ride.time + 0.01) * 1000);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ dismount: { result: 'landed' } });
  });

  it('starts no ragdoll for a landed finish', async () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    await Promise.resolve();
    await Promise.resolve();
    expect(TestWorker.instance?.requests).toEqual([]);
  });

  it('runs the ragdoll from the track end for a finish that falls and then shows the score', async () => {
    const draft = rideDraft({ pieces: [...FELL_PIECES] });
    if (!draft) throw new Error('expected a ride draft');
    expect(draft.ride).toMatchObject({ outcome: 'finished', dismount: { result: 'fell' } });
    expect(needsRagdoll(draft.ride)).toBe(true);

    const scene = start();
    tap(scene, ...FELL_PIECES, 'ride');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(TestWorker.instance?.requests).toHaveLength(1);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({
      screen: 'playing',
      outcome: 'finished',
      dismount: { result: 'fell' },
      ragdollMs: 8,
    });

    scene.update(0, 30000);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'score' });
    expect(publishState.mock.lastCall?.[0].ragdollFrames).toBeGreaterThan(1);
  });

  it('shows the score of a fell finish when the ragdoll worker rejects', async () => {
    TestWorker.autoReply = false;
    const scene = start();
    tap(scene, ...FELL_PIECES, 'ride');
    await Promise.resolve();
    await Promise.resolve();
    const worker = TestWorker.instance;
    const request = worker?.requests[0];
    if (!worker || !request) throw new Error('expected a request');
    worker.respond({ type: 'error', requestId: request.requestId, message: 'boom' });
    await Promise.resolve();
    await Promise.resolve();
    scene.update(0, 30000);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'score', ragdollFrames: 0 });
  });

  it('shows the score of a fell finish when there is no ragdoll worker', () => {
    const scene = start();
    Reflect.set(scene, 'ragdollWorker', undefined);
    tap(scene, ...FELL_PIECES, 'ride');
    scene.update(0, 30000);
    expect(publishState.mock.lastCall?.[0]).toMatchObject({ screen: 'score', ragdollFrames: 0 });
  });

  it('presses a button on a tap but not on a cancelled pointer', () => {
    const scene = start();
    scene.input.emit('pointerup', pointer('straight', true));
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 0 }));
    tap(scene, 'straight');
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 1 }));
  });

  it.each([
    ['release', 'pointerup', false],
    ['cancel', 'pointerup', true],
    ['release outside the canvas', 'pointerupoutside', false],
  ])('shows the pressed state until a %s', (_name, event, wasCanceled) => {
    const scene = start();
    scene.input.emit('pointerdown', pointer('straight'));
    expect(pressed()).toBe('straight');
    scene.input.emit(event, pointer('straight', wasCanceled));
    expect(pressed()).toBeUndefined();
  });

  it.each([
    ['the button in the next row', 'straight', 'bump'],
    ['an enabled button from a disabled one', 'undo', 'straight'],
  ])('does nothing when a tap slides onto %s', (_name, from, to) => {
    const scene = start();
    scene.input.emit('pointerdown', pointer(from));
    scene.input.emit('pointerup', pointer(to));
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 0 }));
    expect(pressed()).toBeUndefined();
  });

  it('fires the button when the press and the release hit it', () => {
    const scene = start();
    scene.input.emit('pointerdown', pointer('straight'));
    tap(scene, 'straight');
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 1 }));
  });

  it('paints Ride pressed for a frame before computing the run on the next one', () => {
    const scene = start();
    tap(scene, 'straight');
    scene.input.emit('pointerup', pointer('ride'));
    expect(pressed()).toBe('ride');
    frame(scene);
    expect(pressed()).toBe('ride');
    expect(screens()).not.toContain('playing');
    frame(scene);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'playing', rides: 1 }));
  });

  it('ignores every tap and press while the ride is pending, and computes it once', () => {
    const scene = start();
    tap(scene, 'straight');
    const straight = pointer('straight');
    const ride = pointer('ride');
    scene.input.emit('pointerup', ride);
    for (const other of [straight, ride]) {
      scene.input.emit('pointerdown', other);
      scene.input.emit('pointerup', other);
      scene.input.emit('pointerupoutside', other);
    }
    expect(pressed()).toBe('ride');
    for (let i = 0; i < 4; i++) frame(scene);
    expect(screens().filter((screen) => screen === 'playing')).toHaveLength(1);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 1, rides: 1 }));
  });

  it.each([
    [
      'restarted',
      (scene: FakeScene): void => {
        scene.create();
      },
    ],
    [
      'shut down and restarted',
      (scene: FakeScene): void => {
        scene.events.emit('shutdown');
        scene.create();
      },
    ],
  ])('drops a pending ride when the scene is %s', (_name, restart) => {
    const scene = start();
    tap(scene, 'straight');
    scene.input.emit('pointerup', pointer('ride'));
    restart(scene);
    frame(scene);
    frame(scene);
    expect(screens()).not.toContain('playing');
  });

  it('reports worker compute time, monotonic readiness margin, and hold fallback frames', async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    TestWorker.autoReply = false;
    const scene = start();
    tap(scene, ...CRASH_PIECES);
    scene.input.emit('pointerup', pointer('ride'));
    frame(scene);
    frame(scene);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'playing', rideMs: 0 }));
    expect(publishState.mock.lastCall?.[0]).not.toHaveProperty('ragdollMs');
    await Promise.resolve();
    const worker = TestWorker.instance;
    const request = worker?.requests[0];
    if (!worker || !request) throw new Error('expected a posted ragdoll request');
    const draft = rideDraft({ pieces: CRASH_PIECES });
    if (!draft) throw new Error('expected a crashing ride');
    now = 20;
    scene.update(0, draft.ride.time * 1000);
    now = 25;
    worker.respond({
      type: 'result',
      requestId: request.requestId,
      crash: runRagdollTask(request),
      computeMs: 12,
    });
    await Promise.resolve();
    expect(publishState).toHaveBeenLastCalledWith(
      expect.objectContaining({
        screen: 'playing',
        rideMs: 0,
        ragdollMs: 12,
        ragdollReadyAtMs: 25,
        crashFrameAtMs: 20,
        readinessMarginMs: -5,
        holdPoseFallback: true,
        holdPoseFallbackFrames: 1,
      }),
    );
    clock.mockRestore();
  });

  it('shows the speedometer only while riding and frees it with the scene', () => {
    const scene = start();
    expect(gauge()?.shown).toBeUndefined();
    tap(scene, 'straight', 'ride');
    frame(scene);
    expect(gauge()?.shown).toBeDefined();
    skip(scene);
    expect(gauge()?.shown).toBeUndefined();
    scene.events.emit('shutdown');
    expect(gauge()?.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not press a disabled button', () => {
    const scene = start();
    draw.drawButtons.mockClear();
    scene.input.emit('pointerdown', pointer('undo'));
    expect(draw.drawButtons).not.toHaveBeenCalled();
  });

  it('hides the score while riding and shows it on a card afterwards', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    scene.update(0, 16);
    expect(gauge()?.shown).toBeGreaterThanOrEqual(0);
    expect(gauge()?.area).toEqual(hudLayout({ width: 844, height: 390 }, insets).gauge);
    expect(onScreen()).toEqual(['×1', '300']);
    expect(draw.drawCard).not.toHaveBeenCalled();
    scene.input.emit('pointerup', { x: 1, y: 1, wasCanceled: false, getDistance: () => 0 });
    expect(draw.drawCard).toHaveBeenCalled();
    expect(draw.drawCard.mock.lastCall?.[4]).toEqual(TEST_WORLD.levels[0]?.stars);
    expect((draw.drawButtons.mock.lastCall?.[2] as { main?: string } | undefined)?.main).toBe('next');
    expect(onScreen()).toEqual(
      expect.arrayContaining([
        STRINGS.outcome('finished'),
        STRINGS.build,
        STRINGS.levels,
        'Dojedź do mety',
        'Zrób 1 hop',
        'Zdobądź 300',
      ]),
    );
  });

  describe('on a dense screen', () => {
    const dense = { width: 1688, height: 780, zoom: 0.5 };

    it('lays out in dp, so the buttons keep their dp size and margins', () => {
      start({}, dense);
      const hud = hudLayout({ width: 844, height: 390 }, insets);
      expect(published()).toEqual([...hud.barButtons, hud.back]);
    });

    it('presses a button where a canvas-pixel pointer lands on its dp rectangle', () => {
      const scene = start({}, dense);
      const button = publishState.mock.lastCall?.[0].buttons.find((b) => b.id === 'straight');
      if (!button) throw new Error('no straight button');
      const centre = { x: (button.x + button.width / 2) * 2, y: (button.y + button.height / 2) * 2 };
      scene.input.emit('pointerdown', { ...centre, wasCanceled: false, getDistance: () => 0 });
      expect(pressed()).toBe('straight');
    });

    it('measures the tap slop in dp, not in canvas pixels', () => {
      const scene = start({}, dense);
      const button = publishState.mock.lastCall?.[0].buttons.find((b) => b.id === 'straight');
      if (!button) throw new Error('no straight button');
      const centre = { x: (button.x + button.width / 2) * 2, y: (button.y + button.height / 2) * 2 };
      scene.input.emit('pointerdown', { ...centre, wasCanceled: false, getDistance: () => 0 });
      scene.input.emit('pointerup', { ...centre, wasCanceled: false, getDistance: () => (TAP_SLOP_PX + 1) * 2 });
      expect(dimmed()).toEqual([true, true]);
      scene.input.emit('pointerdown', { ...centre, wasCanceled: false, getDistance: () => 0 });
      scene.input.emit('pointerup', { ...centre, wasCanceled: false, getDistance: () => TAP_SLOP_PX * 2 });
      expect(dimmed()).toEqual([false, false]);
    });

    it('zooms the camera to canvas pixels per dp from the top-left corner', () => {
      expect(start({}, dense).cameraCalls).toEqual([
        ['origin', 0, 0],
        ['zoom', 2],
      ]);
    });

    it('leaves a plain screen at zoom 1 and text resolution 1', () => {
      expect(start().cameraCalls).toContainEqual(['zoom', 1]);
      expect([...written].every((t) => t.resolution === 1)).toBe(true);
    });

    it('rasterises text at the canvas density', () => {
      start({}, dense);
      expect(written.size).toBeGreaterThan(0);
      expect([...written].every((t) => t.resolution === 2)).toBe(true);
    });
  });

  it('dims Ride and Undo until there is a piece', () => {
    const scene = start();
    expect(dimmed()).toEqual([true, true]);
    tap(scene, 'straight');
    expect(dimmed()).toEqual([false, false]);
  });

  it('moves the buttons with the safe area and the screen size, and can release a press afterwards', () => {
    Object.assign(insets, { left: 48, bottom: 16 });
    const scene = start();
    const barFor = (width: number, height: number): readonly Button[] => {
      const hud = hudLayout({ width, height }, insets);
      return [...hud.barButtons, hud.back];
    };
    expect(published()).toEqual(barFor(844, 390));

    scene.input.emit('pointerdown', pointer('straight'));
    Object.assign(insets, { left: 0, bottom: 40 });
    Object.assign(scene.scale, { width: 390, height: 844 });
    scene.scale.emit('resize');
    expect(published()).toEqual(barFor(390, 844));
    scene.input.emit('pointerupoutside');
    expect(pressed()).toBeUndefined();
  });

  it('dresses the rider in the saved look, and a thing the player does not have shows as the default one', () => {
    start({ progress: { ...freshProgress(), look: { head: 'none', hairColor: 'red' } } });
    expect(riders.at(-1)?.look).toEqual({ head: 'none', top: 'tshirt', hair: 'short', hairColor: 'red' });
    start({ progress: { ...freshProgress(), look: { head: 'crown', top: 'hoodie' } } });
    expect(riders.at(-1)?.look).toEqual({ head: 'helmet', top: 'tshirt', hair: 'short', hairColor: 'brown' });
  });

  it('seats the rider on the deck while building, then draws it riding and ragdolled', async () => {
    const scene = start();
    const figure = (): string | undefined => (riders.at(-1)?.draw.mock.lastCall?.[0] as { kind: string }).kind;
    expect(figure()).toBe('seated');
    tap(scene, ...CRASH_PIECES, 'ride');
    expect(figure()).toBe('seated');
    await vi.waitFor(() => {
      scene.update(0, 2000);
      expect(figure()).toBe('ragdoll');
    });
    scene.events.emit('shutdown');
    expect(riders.at(-1)?.destroy).toHaveBeenCalledOnce();
  });

  it.each([
    ['playground', 0],
    ['mine', 0],
    ['mine', 50],
    ['mine', 100],
    ['mine', 200],
  ])('keeps the held rider moving on %s and hands over to a ragdoll %i ms late without a jump', async (theme, late) => {
    TestWorker.autoReply = false;
    motions.built.mockClear();
    const scene = start({ worlds: [{ ...TEST_WORLD, theme }] });
    const figure = (): Figure => riders.at(-1)?.draw.mock.lastCall?.[0] as Figure;
    const partsNow = (): Parts => {
      const now = figure();
      if (now.kind === 'standing') throw new Error('standing figure');
      return now.parts;
    };
    tap(scene, ...CRASH_PIECES, 'ride');
    await Promise.resolve();
    const worker = TestWorker.instance;
    const request = worker?.requests[0];
    const draft = rideDraft({ pieces: CRASH_PIECES });
    if (!worker || !request || !draft) throw new Error('expected a crashing ride');
    scene.update(0, draft.ride.time * 1000);
    const early = partsNow();
    scene.update(0, 100 + late);
    const held = partsNow();
    expect(figure().kind).toBe('seated');
    expect(held.arm.angle).not.toBeCloseTo(early.arm.angle, 3);
    worker.respond({ type: 'result', requestId: request.requestId, crash: runRagdollTask(request), computeMs: 12 });
    await Promise.resolve();
    scene.update(0, 1);
    expect(figure().kind).toBe('ragdoll');
    for (const name of DRAW_ORDER) {
      expect(Math.hypot(partsNow()[name].x - held[name].x, partsNow()[name].y - held[name].y)).toBeLessThan(0.05);
    }
    expect(motions.built).toHaveBeenCalledOnce();
  });

  it('shows the score and the checklist, then goes back to build with the track kept', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    skip(scene);
    const { score } = publishState.mock.lastCall?.[0] as { score?: number };
    expect(onScreen()).toEqual(expect.arrayContaining([String(score)]));
    scene.update(0, 600);
    expect(published().map((b) => b.id)).toEqual(['levels', 'build', 'next']);
    tap(scene, 'build');
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'build', pieceCount: 1 }));
  });

  it('starts on the first level that is not at three stars and counts against its budget', () => {
    const progress: Progress = { ...freshProgress(), levels: { t1: { stars: 3, bestScore: 1, attempts: 1 } } };
    start({ progress });
    expect(publishState).toHaveBeenLastCalledWith(
      expect.objectContaining({ levelId: 't2', budget: 4, screen: 'build' }),
    );
    expect(published().map((b) => b.id)).toEqual(['straight', 'curve-down', 'undo', 'clear', 'ride', 'back']);
    expect(onScreen()).toContain('0/4');
  });

  it('opens the level it is asked to', () => {
    const scene = start();
    tap(scene, 'straight');
    (scene as unknown as { openLevel: (ref: object) => void }).openLevel({ worldId: 'tw', levelIndex: 1 });
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ levelId: 't2', pieceCount: 0 }));
  });

  it('saves the progress once per result and publishes the stars', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    expect(save).not.toHaveBeenCalled();
    skip(scene);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.lastCall?.[0].levels.t1).toMatchObject({ stars: 1, attempts: 1 });
    expect(publishState).toHaveBeenLastCalledWith(
      expect.objectContaining({ screen: 'score', stars: 1, goalsMet: [true, false, false] }),
    );
    scene.update(0, 600);
    scene.update(0, 600);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('goes on to the next level with Next', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    skip(scene);
    scene.update(0, 600);
    tap(scene, 'next');
    expect(publishState).toHaveBeenLastCalledWith(
      expect.objectContaining({ screen: 'build', levelId: 't2', pieceCount: 0 }),
    );
  });

  it('does not record or save a ride that Android back interrupts, and returns to build', () => {
    const scene = start();
    tap(scene, 'straight', 'ride');
    expect(scene.handleBack()).toBe(true);
    expect(save).not.toHaveBeenCalled();
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'build', pieceCount: 1 }));
  });

  it('leaves back on the build screen to the app, so the exit hint still works', () => {
    const scene = start();
    tap(scene, 'straight');
    expect(scene.handleBack()).toBe(false);
  });

  it('hands Levels and Android back to the level select seam once it is connected', () => {
    const onExitLevel = vi.fn();
    const scene = start({ onExitLevel });
    expect(scene.handleBack()).toBe(true);
    expect(onExitLevel).toHaveBeenCalledTimes(1);
    tap(scene, 'straight', 'ride');
    skip(scene);
    scene.update(0, 600);
    tap(scene, 'levels');
    expect(onExitLevel).toHaveBeenCalledTimes(2);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'score' }));
  });
});

describe('RideScene sounds', () => {
  const played = (...ids: readonly string[]): string[] => {
    const play = vi.fn();
    const scene = start({ play });
    tap(scene, ...ids);
    return play.mock.calls.map(([event]) => event as string);
  };

  it('plays place, undo and trash once each and start alone for Jedz', () => {
    expect(played('straight', 'curve-down', 'undo', 'clear', 'straight', 'ride')).toEqual([
      'place',
      'place',
      'undo',
      'trash',
      'place',
      'start',
    ]);
  });

  it.each([
    ['lands on the feet', ['straight'] as const, 'feet', true],
    ['falls', FELL_PIECES, 'fall', true],
    ['flies off the rail', CRASH_PIECES, 'fall', false],
    ['is thrown off mid-rail', ['curve-down', 'bump'] as const, 'fall', false],
    ['flies off the end', ['curve-down', 'curve-down', 'curve-down'] as const, 'fall', true],
    ['stalls', ['curve-up', 'curve-up', 'curve-up', 'bump'] as const, undefined, false],
    ['hops over the stop', ['straight', 'bump'] as const, 'feet', true],
    ['falls after a hop over the stop', ['bump', 'straight', 'bump', 'straight'] as const, 'fall', true],
  ])(
    'sounds a ride in a cart that %s as on a slide, rolling only while the cart does',
    async (_name, pieces, outcome, stands) => {
      const fades: (number | undefined)[] = [];
      const heard = async (theme: string): Promise<string[]> => {
        const log: string[] = [];
        let frames = 0;
        const note = (what: string): void => {
          log.push(`${String(frames)} ${what}`);
        };
        const scene = start({
          play: note,
          worlds: [{ ...TEST_WORLD, theme }],
          rideLoop: {
            startRide: () => {
              note('loop:start');
            },
            setRideSpeed: (level: number) => {
              note(`speed ${String(level)}`);
            },
            stopRide: (fadeS?: number) => {
              fades.push(fadeS);
              note('loop:stop');
            },
          },
        });
        tap(scene, ...pieces, 'ride');
        for (let i = 0; i < 3; i += 1) await Promise.resolve();
        for (frames = 1; frames <= 600; frames += 1) scene.update(0, 16);
        return log;
      };
      const onSlide = await heard('playground');
      const count = (what: string): number => onSlide.filter((entry) => entry.endsWith(` ${what}`)).length;
      expect([count('start'), count('loop:start'), count('loop:stop')]).toEqual([1, 1, 1]);
      const outcomes = onSlide.map((entry) => entry.split(' ')[1]).filter((what) => what === 'feet' || what === 'fall');
      expect(outcomes).toEqual(outcome === undefined ? [] : [outcome]);
      const inCart = await heard('mine');
      const cues = (log: readonly string[]): string[] => log.filter((entry) => !/speed|loop:stop/.test(entry));
      // the loop is steered until it stops, so only the speeds up to there are the slide's
      const stopped = (log: readonly string[]): number =>
        Number(log.find((entry) => entry.endsWith(' loop:stop'))?.split(' ')[0]);
      expect(cues(inCart)).toEqual(cues(onSlide));
      expect(inCart.filter((entry) => entry.endsWith(' loop:stop'))).toHaveLength(1);
      expect(inCart.filter((entry) => entry.includes('speed'))).toEqual(
        onSlide.filter((entry) => entry.includes('speed') && Number(entry.split(' ')[0]) < stopped(inCart)),
      );
      // the cart comes to stand at the stop, and only then does the rider take off or fall
      const early = stopped(onSlide) - stopped(inCart);
      const run = prepareRide({ pieces: [...pieces] }, levelContext(TEST_WORLD, testSession().level));
      if (!run) throw new Error('no ride');
      const rest = cartRestsAt(run.ride, run.nodes, MIN_PLAYBACK_SCALE);
      expect(Math.abs(early - (run.ride.time - rest) / 0.016)).toBeLessThanOrEqual(1);
      expect(early > 1).toBe(stands);
      expect(fades).toEqual([undefined, 0.15]);
    },
  );

  it.each([
    [
      'a tap that skips the ride',
      (scene: FakeScene): void => {
        skip(scene);
        scene.update(0, 100);
      },
      ROLL_FADE_S,
    ],
    [
      'leaving the level',
      (scene: FakeScene): void => {
        scene.handleBack();
        scene.update(0, 100);
      },
      undefined,
    ],
    // a scene that has shut down gets no more frames
    [
      'the scene shutting down',
      (scene: FakeScene): void => {
        scene.events.emit('shutdown');
      },
      undefined,
    ],
  ])('stops the rolling noise of a cart once on %s', (_name, end, fade) => {
    const stopRide = vi.fn();
    const startRide = vi.fn();
    const scene = start({
      worlds: [{ ...TEST_WORLD, theme: 'mine' }],
      rideLoop: { startRide, setRideSpeed: vi.fn(), stopRide },
    });
    tap(scene, 'straight', 'ride');
    scene.update(0, 100);
    end(scene);
    expect(startRide).toHaveBeenCalledOnce();
    expect(stopRide.mock.calls).toEqual([[fade]]);
  });

  it('plays the one fall of a rider thrown from a cart mid-rail at the first hit of the rail, not of the ground', async () => {
    const { crash, ride, nodes } = recordedRun('flewOffMidSlide');
    if (!crash) throw new Error('expected a ragdoll');
    const hit = ride.time + (firstTouchOf(crash, nodes) ?? Number.NaN);
    expect(ride.time + (impactOf(crash)?.t ?? Number.NaN) - hit).toBeGreaterThan(0.5);
    const heard: number[] = [];
    let elapsed = 0;
    const scene = start({
      play: (event) => {
        if (event === 'fall') heard.push(elapsed);
      },
      worlds: WORLDS.map((world) => (world.id === 'w1' ? { ...world, theme: 'mine' } : world)),
      entry: { worldId: 'w1', levelIndex: 3 },
    });
    tap(scene, ...RECORDED.flewOffMidSlide[1], 'ride');
    for (let i = 0; i < 3; i += 1) await Promise.resolve();
    for (let i = 0; i < 300; i += 1) {
      // sounds are asked for before the frame is drawn, one step past the last drawn time
      elapsed = (playbackSpy.mock.lastCall?.[2] ?? 0) + 0.016;
      scene.update(0, 16);
    }
    expect(heard).toHaveLength(1);
    expect(heard[0]).toBeGreaterThanOrEqual(hit);
    expect(heard[0]).toBeLessThan(hit + 0.04);
  });

  it('gives the rider the cart of the world, on the deck and on the ride', () => {
    const scene = start({ worlds: [{ ...TEST_WORLD, theme: 'mine' }] });
    const figure = (): Figure => riders.at(-1)?.draw.mock.lastCall?.[0] as Figure;
    expect(riders.at(-1)?.setCart).toHaveBeenLastCalledWith(themeOf('mine').cart);
    expect(figure().cart).toBeDefined();
    tap(scene, 'straight', 'ride');
    scene.update(0, 200);
    expect(figure().cart).toBeDefined();
    skip(scene);
    expect(figure().cart).toBeDefined();
  });

  it.each([
    ['curve-down', 5],
    ['straight', 2],
  ])('frames a rider in a cart under the top bar of a small phone, %s %i times', (kind, count) => {
    const screen = { width: 568, height: 320 };
    const scene = start({ worlds: [{ ...TEST_WORLD, theme: 'mine' }] }, screen);
    tap(scene, ...Array<string>(count).fill(kind));
    const [figure, view] = riders.at(-1)?.draw.mock.lastCall as [Figure, ViewTransform];
    if (figure.kind !== 'seated') throw new Error('not seated');
    const { head } = figure.parts;
    const top = view.toScreen(head).y - HELMET_TOP * riderRadius(view.scale);
    const { topBar } = hudLayout(screen, insets, TEST_WORLD.pieces);
    expect(top).toBeGreaterThanOrEqual(topBar.height);
  });

  // the camera trails a rider thrown upwards, who leaves the top of the screen for a moment on a slide just the same
  const THROWN_ABOVE_DP = 45;

  it.each([
    ['lands', ['straight']],
    ['hops and lands', ['curve-down', 'curve-up', 'bump']],
    ['falls', FELL_PIECES],
    ['flies off the rail', CRASH_PIECES],
  ])('cuts nothing off a rider in a cart that %s on a small phone', async (_name, pieces) => {
    const screen = { width: 568, height: 320 };
    const scene = start({ worlds: [{ ...TEST_WORLD, theme: 'mine' }] }, screen);
    const { cart } = themeOf('mine');
    if (!cart) throw new Error('the mine has no cart');
    tap(scene, ...pieces, 'ride');
    for (let i = 0; i < 3; i += 1) await Promise.resolve();
    for (let i = 0; i < 600; i += 1) {
      scene.update(0, 16);
      const [figure, view] = riders.at(-1)?.draw.mock.lastCall as [Figure, ViewTransform];
      // an empty cart may be left behind as the camera follows the rider
      const spots = [
        ...riderSpots(figure, view.scale),
        ...(figure.inCart && figure.cart ? cartSpots(cart, figure.cart, view.scale) : []),
      ].map((spot) => ({ ...view.toScreen(spot), r: spot.r * view.scale }));
      const edges = [
        Math.min(...spots.map(({ x, r }) => x - r)),
        Math.min(...spots.map(({ y, r }) => y - r)) + (figure.kind === 'ragdoll' ? THROWN_ABOVE_DP : 0),
        screen.width - Math.max(...spots.map(({ x, r }) => x + r)),
        screen.height - Math.max(...spots.map(({ y, r }) => y + r)),
      ];
      expect(Math.min(...edges), `frame ${String(i)}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('plays nothing for buttons that are dimmed and for a tap on nothing', () => {
    const play = vi.fn();
    const scene = start({ play });
    expect(published().find((b) => b.id === 'undo')).toBeDefined();
    tap(scene, 'undo', 'clear', 'ride');
    skip(scene);
    expect(play).not.toHaveBeenCalled();
  });

  it('plays nothing for a piece the level will not take any more', () => {
    const play = vi.fn();
    const scene = start({ play });
    for (let i = 0; i < 20; i += 1) tap(scene, 'straight');
    const placed = play.mock.calls.length;
    tap(scene, 'straight');
    expect(placed).toBeGreaterThan(0);
    expect(play).toHaveBeenCalledTimes(placed);
  });

  it('plays one tap for the clear question and trash only once it is confirmed', () => {
    expect(played('straight', 'straight', 'straight', 'clear', 'cancel')).toEqual([
      'place',
      'place',
      'place',
      'tap',
      'tap',
    ]);
    expect(played('straight', 'straight', 'straight', 'clear', 'confirm')).toEqual([
      'place',
      'place',
      'place',
      'tap',
      'trash',
    ]);
  });

  it('leaves the sound of Levels and Android back to the navigator, so each gives one sound and not two', () => {
    const play = vi.fn();
    const onExitLevel = vi.fn();
    const scene = start({ play, onExitLevel });
    scene.handleBack();
    tap(scene, 'straight', 'ride');
    skip(scene);
    scene.update(0, 600);
    tap(scene, 'levels');
    expect(onExitLevel).toHaveBeenCalledTimes(2);
    expect(play.mock.calls.map(([event]) => event as string)).toEqual(['place', 'start', 'feet', 'star1']);
  });

  it('plays the outcome and the stars once for the tap that skips the ride and taps once for Build on the result', () => {
    const play = vi.fn();
    const scene = start({ play });
    tap(scene, 'straight', 'ride');
    skip(scene);
    scene.update(0, 600);
    tap(scene, 'build');
    expect(play.mock.calls.map(([event]) => event as string)).toEqual(['place', 'start', 'feet', 'star1', 'tap']);
  });

  it('plays nothing on its own when no sound port is given', () => {
    const scene = start();
    expect(() => {
      tap(scene, 'straight', 'ride');
    }).not.toThrow();
  });
});

describe('RideScene ride sounds', () => {
  const rig = (): { log: string[]; deps: Partial<SceneDeps> } => {
    const log: string[] = [];
    return {
      log,
      deps: {
        play: (event): void => {
          log.push(event);
        },
        rideLoop: {
          startRide: (): void => {
            log.push('loop:start');
          },
          setRideSpeed: (): void => undefined,
          stopRide: (): void => {
            log.push('loop:stop');
          },
        },
      },
    };
  };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i += 1) await Promise.resolve();
  };
  const screenNow = (): string | undefined => publishState.mock.lastCall?.[0].screen;
  const ridden = (scene: FakeScene, limit = 600): void => {
    for (let i = 0; i < limit && screenNow() === 'playing'; i += 1) scene.update(0, 50);
  };

  it('rides a landing with the loop around the cues and the stars after the feet', () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, 'straight', 'ride');
    ridden(scene);
    expect(log).toEqual(['place', 'start', 'loop:start', 'loop:stop', 'feet', 'star1']);
  });

  it('plays one fall for a crash, none of it again in the slow-motion replay, and no loop in it', async () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, ...FELL_PIECES, 'ride');
    await settle();
    ridden(scene);
    expect(screenNow()).toBe('score');
    expect(log.filter((e) => e === 'fall')).toHaveLength(1);
    expect(log.filter((e) => e === 'loop:start')).toHaveLength(1);
    expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
    expect(log.indexOf('loop:stop')).toBeLessThan(log.indexOf('fall'));
  });

  it('plays a crash with no stars without a single star', async () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, ...CRASH_PIECES, 'ride');
    await settle();
    ridden(scene);
    expect(log).toContain('fall');
    expect(log.filter((e) => /^star\d/.test(e))).toEqual([]);
  });

  it('skips to the outcome and the stars once, with no hop cue and the loop stopped', async () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, ...FELL_PIECES, 'ride');
    await settle();
    scene.update(0, 100);
    skip(scene);
    for (let i = 0; i < 20; i += 1) frame(scene);
    expect(log.slice(0, 4)).toEqual(['place', 'place', 'place', 'place']);
    expect(log.filter((e) => e === 'takeoff' || e === 'hopland')).toEqual([]);
    expect(log.filter((e) => e === 'fall')).toHaveLength(1);
    expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
  });

  it('skips a ride with a hop without its takeoff or landing and plays the feet and the stars once', () => {
    const { log, deps } = rig();
    const scene = start({
      ...deps,
      worlds: WORLDS,
      entry: { worldId: 'w1', levelIndex: 3 },
    });
    tap(scene, 'straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'ride');
    frame(scene);
    skip(scene);
    for (let i = 0; i < 40; i += 1) frame(scene);
    expect(log.filter((e) => e !== 'place')).toEqual([
      'start',
      'loop:start',
      'loop:stop',
      'feet',
      'star1',
      'star2',
      'star3',
    ]);
  });

  it('stops the loop when another level is opened mid-ride', () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, 'straight', 'ride');
    frame(scene);
    (scene as unknown as { openLevel: (ref: object) => void }).openLevel({ worldId: 'tw', levelIndex: 1 });
    expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
  });

  it('stops the loop when the scene is created again mid-ride', () => {
    const { log, deps } = rig();
    const scene = start(deps);
    tap(scene, 'straight', 'ride');
    frame(scene);
    scene.create();
    expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
  });

  describe('every way out of the ride stops the loop', () => {
    const ways: [string, (scene: FakeScene) => void][] = [
      [
        'the skip tap',
        (scene): void => {
          skip(scene);
        },
      ],
      ['Android back', (scene): void => void scene.handleBack()],
      [
        'the end of the ride',
        (scene): void => {
          ridden(scene);
        },
      ],
      [
        'the shutdown of the scene',
        (scene): void => {
          scene.events.emit('shutdown');
        },
      ],
      [
        'the destruction of the scene',
        (scene): void => {
          scene.events.emit('destroy');
        },
      ],
    ];

    it.each(ways)('stops it on %s', (_name, leave) => {
      const { log, deps } = rig();
      const scene = start(deps);
      tap(scene, 'straight', 'ride');
      frame(scene);
      expect(log).toContain('loop:start');
      leave(scene);
      expect(log.filter((e) => e === 'loop:start')).toHaveLength(1);
      expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
      scene.events.emit('shutdown');
      expect(log.filter((e) => e === 'loop:stop')).toHaveLength(1);
    });

    it('does not leave a destroy listener behind after a shutdown', () => {
      const { deps } = rig();
      const scene = start(deps);
      scene.events.emit('shutdown');
      expect(scene.events.listenerCount('destroy')).toBe(0);
    });
  });

  it('still plays the whole ride when the reduced motion setting is on', () => {
    const { log, deps } = rig();
    const scene = start({ ...deps, reducedMotion: () => true });
    tap(scene, 'straight', 'ride');
    ridden(scene);
    expect(log).toEqual(['place', 'start', 'loop:start', 'loop:stop', 'feet', 'star1']);
  });
});

describe('RideScene reward window', () => {
  const cap = { kind: 'skin', id: 'cap', when: 'complete' } as const;
  const rewarded = {
    ...TEST_WORLD,
    levels: TEST_WORLD.levels.map((level, i) => (i === 0 ? { ...level, reward: cap } : level)),
  };
  const frames = (scene: FakeScene, count: number): void => {
    for (let i = 0; i < count; i += 1) frame(scene);
  };
  const dialog = (): { id: string; active: boolean } | undefined => publishState.mock.lastCall?.[0].rewardDialog;
  const saved = (): Progress | undefined => save.mock.lastCall?.[0];
  // a real tap presses the button before it lets go
  const answer = (scene: FakeScene, id: string): void => {
    scene.input.emit('pointerdown', pointer(id));
    scene.input.emit('pointerup', pointer(id));
  };
  // the result is ready after 0.5 s and its window answers 0.5 s after that
  const opened = (deps: Partial<SceneDeps> = {}): FakeScene => {
    const scene = start({ worlds: [rewarded], ...deps });
    tap(scene, 'straight', 'ride');
    skip(scene);
    frames(scene, 40);
    return scene;
  };
  it('plays reward once when the window opens and not again while it is answered', () => {
    const play = vi.fn();
    const scene = opened({ play });
    frames(scene, 40);
    expect(play.mock.calls.filter(([event]) => event === 'reward')).toHaveLength(1);
    answer(scene, 'later');
    frames(scene, 5);
    expect(play.mock.calls.filter(([event]) => event === 'reward')).toHaveLength(1);
  });

  const answerable = (deps: Partial<SceneDeps> = {}): FakeScene => {
    const scene = opened(deps);
    frames(scene, 40);
    return scene;
  };

  it('saves the reward with the stars at once and opens the window when the result is ready', () => {
    const scene = start({ worlds: [rewarded] });
    tap(scene, 'straight', 'ride');
    skip(scene);
    expect(saved()?.rewards).toEqual(['skin:cap']);
    expect(dialog()).toBeUndefined();
    expect(rewardWindows.at(-1)?.view).toBeUndefined();
    frames(scene, 40);
    expect(dialog()).toEqual({ id: 'cap', active: false });
    expect(rewardWindows.at(-1)?.view).toMatchObject({ name: 'Czapka z daszkiem' });
    frames(scene, 40);
    expect(dialog()).toEqual({ id: 'cap', active: true });
    expect(published().map((b) => b.id)).toEqual(['later', 'wear']);
  });

  it('keeps Next, Levels, the exit and Android back from acting before the window is answered', () => {
    const onExitLevel = vi.fn();
    const scene = start({ worlds: [rewarded], onExitLevel });
    tap(scene, 'straight', 'ride');
    skip(scene);
    expect(scene.handleBack()).toBe(true);
    frames(scene, 40);
    expect(scene.handleBack()).toBe(true);
    expect(published()).toEqual([]);
    expect(onExitLevel).not.toHaveBeenCalled();
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ screen: 'score' }));
    expect(dialog()).toEqual({ id: 'cap', active: false });
  });

  it('does nothing for a press during the lock that is released after it', () => {
    const scene = opened();
    const { buttons } = rewardLayout({ width: 844, height: 390 }, insets);
    const wear = buttons.find((b) => b.id === 'wear');
    if (!wear) throw new Error('no wear button');
    const at = { x: wear.x + 4, y: wear.y + 4, wasCanceled: false, getDistance: (): number => 0 };
    scene.input.emit('pointerdown', at);
    scene.input.emit('pointerup', at);
    frames(scene, 40);
    scene.input.emit('pointerup', at);
    expect(dialog()).toEqual({ id: 'cap', active: true });
    expect(saved()?.look).toEqual({});
  });

  it('wears the thing on Wear it, saves it with the stars once and changes the rider at once', () => {
    const scene = answerable();
    const before = save.mock.calls.length;
    answer(scene, 'wear');
    expect(save).toHaveBeenCalledTimes(before + 1);
    expect(saved()?.look).toEqual({ head: 'cap' });
    expect(saved()?.rewards).toEqual(['skin:cap']);
    expect(saved()?.levels.t1?.stars).toBeGreaterThan(0);
    expect(riders.at(-1)?.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ head: 'cap' }));
    expect(dialog()).toBeUndefined();
    expect(rewardWindows.at(-1)?.view).toBeUndefined();
    expect(published().map((b) => b.id)).toEqual(['levels', 'build', 'next']);
  });

  it('closes on Later and on Android back without saving a look, and the result works again', () => {
    const closers: ((scene: FakeScene) => void)[] = [
      (scene): void => {
        answer(scene, 'later');
      },
      (scene): void => {
        scene.handleBack();
      },
    ];
    for (const close of closers) {
      const onExitLevel = vi.fn();
      const scene = answerable({ onExitLevel });
      const before = save.mock.calls.length;
      close(scene);
      expect(dialog()).toBeUndefined();
      expect(save).toHaveBeenCalledTimes(before);
      expect(saved()?.look).toEqual({});
      expect(onExitLevel).not.toHaveBeenCalled();
      tap(scene, 'levels');
      expect(onExitLevel).toHaveBeenCalledTimes(1);
    }
  });

  it('ignores a tap on the backdrop and frees the window on shutdown', () => {
    const scene = answerable();
    skip(scene);
    expect(dialog()).toEqual({ id: 'cap', active: true });
    scene.events.emit('shutdown');
    expect(rewardWindows.at(-1)?.destroyed).toBe(true);
  });

  it('opens no window for a reward the save already holds', () => {
    const earned: Progress = { ...freshProgress(), rewards: ['skin:cap'] };
    const scene = start({ worlds: [rewarded], progress: earned });
    tap(scene, 'straight', 'ride');
    skip(scene);
    frames(scene, 80);
    expect(dialog()).toBeUndefined();
    expect(published().map((b) => b.id)).toEqual(['levels', 'build', 'next']);
  });
});

describe('RideScene new world window', () => {
  const cap = { kind: 'skin', id: 'cap', when: 'complete' } as const;
  const rewarded = {
    ...TEST_WORLD,
    levels: TEST_WORLD.levels.map((level, i) => (i === 0 ? { ...level, reward: cap } : level)),
  };
  // already open, and the one after the level's own world
  const open = { ...TEST_WORLD, id: 'open', order: 2 };
  const third = { ...TEST_WORLD, id: 'third', order: 3, unlock: { minStars: 1 } };
  const fourth = { ...third, id: 'fourth', order: 4 };
  const frames = (scene: FakeScene, count: number): void => {
    for (let i = 0; i < count; i += 1) frame(scene);
  };
  const last = (): Parameters<typeof publishState>[0] | undefined => publishState.mock.lastCall?.[0];
  const view = (): { name: string } | undefined => rewardWindows.at(-1)?.view;
  const ids = (): string[] => published().map((b) => b.id);
  const ridden = (deps: Partial<SceneDeps> = {}): FakeScene => {
    const scene = start({ worlds: [TEST_WORLD, open, third], ...deps });
    tap(scene, 'straight', 'ride');
    skip(scene);
    return scene;
  };
  // the result is ready after 0.5 s and its window answers 0.5 s after that
  const answerable = (deps: Partial<SceneDeps> = {}): FakeScene => {
    const scene = ridden(deps);
    frames(scene, 80);
    return scene;
  };
  const answer = (scene: FakeScene, id: string): void => {
    scene.input.emit('pointerdown', pointer(id));
    scene.input.emit('pointerup', pointer(id));
  };

  it('asks for the unlocked world on Go, not for the one after the current level', () => {
    const onOpenWorld = vi.fn<(worldId: string) => void>();
    const onNextWorld = vi.fn();
    const play = vi.fn();
    const scene = answerable({ onOpenWorld, onNextWorld, play });
    play.mockClear();
    answer(scene, 'go');
    expect(onOpenWorld.mock.calls).toEqual([['third']]);
    expect(onNextWorld).not.toHaveBeenCalled();
    // the menu plays the tap for this step
    expect(play).not.toHaveBeenCalled();
  });

  it('closes every window on Go when nothing takes over the navigation', () => {
    const scene = answerable({ worlds: [TEST_WORLD, open, third, fourth] });
    answer(scene, 'go');
    expect(last()?.worldDialog).toBeUndefined();
    expect(view()).toBeUndefined();
    expect(ids()).toContain('levels');
  });

  it('publishes and draws the window of the world', () => {
    const scene = ridden();
    expect(last()?.worldDialog).toBeUndefined();
    frames(scene, 40);
    expect(last()?.worldDialog).toEqual({ id: 'third', active: false });
    expect(last()?.rewardDialog).toBeUndefined();
    expect(published()).toEqual([]);
    frames(scene, 40);
    expect(last()?.worldDialog).toEqual({ id: 'third', active: true });
    expect(ids()).toEqual(['later', 'go']);
    expect(view()).toMatchObject({ title: 'Nowy świat!' });
  });

  it('redraws for the next window at once and locks it', () => {
    const scene = answerable({ worlds: [TEST_WORLD, open, third, fourth] });
    const before = rewardWindows.at(-1)?.updates ?? 0;
    answer(scene, 'later');
    expect(last()?.worldDialog).toEqual({ id: 'fourth', active: false });
    expect(rewardWindows.at(-1)?.updates).toBeGreaterThan(before);
    expect(view()).toMatchObject({ picture: { theme: fourth.theme } });
    expect(published()).toEqual([]);
  });

  it('stops a fast second tap after Wear it at the lock of the world window', () => {
    const onOpenWorld = vi.fn();
    const scene = answerable({ worlds: [rewarded, open, third], onOpenWorld });
    const at = pointer('wear');
    answer(scene, 'wear');
    frame(scene);
    scene.input.emit('pointerdown', at);
    scene.input.emit('pointerup', at);
    frames(scene, 40);
    expect(onOpenWorld).not.toHaveBeenCalled();
    expect(last()?.worldDialog).toEqual({ id: 'third', active: true });
  });

  it('lets no finger held across the change of window answer the next one', () => {
    const scene = answerable({ worlds: [rewarded, open, third] });
    const later = pointer('later');
    scene.input.emit('pointerdown', later);
    scene.handleBack();
    frames(scene, 40);
    scene.input.emit('pointerup', later);
    expect(last()?.worldDialog).toEqual({ id: 'third', active: true });
  });

  it('lets no finger held on the last window act on the result under it', () => {
    const onExitLevel = vi.fn();
    const scene = answerable({ onExitLevel });
    const { buttons } = rewardLayout({ width: 844, height: 390 }, insets, 'world');
    const later = buttons[0];
    if (!later) throw new Error('no Later button');
    // low on the button, where a button of the result lies under it
    const at = { x: later.x + 4, y: later.y + later.height - 4, wasCanceled: false, getDistance: (): number => 0 };
    scene.input.emit('pointerdown', at);
    scene.handleBack();
    const under = published().find((b) => at.x >= b.x && at.x < b.x + b.width && at.y >= b.y && at.y < b.y + b.height);
    expect(under).toBeDefined();
    const rides = publishState.mock.calls.length;
    scene.input.emit('pointerup', at);
    expect(publishState.mock.calls.length).toBe(rides);
    expect(onExitLevel).not.toHaveBeenCalled();
    // the next tap is an ordinary one again
    tap(scene, 'levels');
    expect(onExitLevel).toHaveBeenCalledTimes(1);
  });

  it.each(['later', 'back'] as const)('returns to the result on %s without leaving the level', (way) => {
    const onExitLevel = vi.fn();
    const onOpenWorld = vi.fn();
    const scene = answerable({ onExitLevel, onOpenWorld });
    if (way === 'back') expect(scene.handleBack()).toBe(true);
    else answer(scene, 'later');
    expect(last()?.worldDialog).toBeUndefined();
    expect(view()).toBeUndefined();
    expect(ids()).toContain('levels');
    expect(onExitLevel).not.toHaveBeenCalled();
    expect(onOpenWorld).not.toHaveBeenCalled();
  });

  it('keeps Android back from leaving while the window is up or about to be', () => {
    const onExitLevel = vi.fn();
    const scene = ridden({ onExitLevel });
    expect(scene.handleBack()).toBe(true);
    frames(scene, 40);
    expect(scene.handleBack()).toBe(true);
    expect(last()?.worldDialog).toEqual({ id: 'third', active: false });
    expect(onExitLevel).not.toHaveBeenCalled();
  });
});
