import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  DEFAULT_LOOK,
  DEMO_TRACK,
  PIECES,
  groundYOf,
  levelContext,
  MAX_PIECES,
  playbackAt,
  rideDraft,
  RIDER_HEIGHT,
  seatedPose,
  SLOWMO_SPEED,
  SLOWMO_WINDOW,
  standingPose,
  TRACK_START,
  type DraftRun,
  type PieceKind,
  type Playback,
  type Point,
} from '../../core';
import { WORLDS } from '../../content/worlds';
import type { Insets } from '../../platform/safeArea';
import { hudLayout, worldInsets } from './layout';
import { HATS } from '../lookArt/hats';
import { deckHeadTop } from '../riderArt';
import { deckHeadroom } from './riderPose';
import { flagPoint, sandboxSpan, sceneExtent } from './stageProps';
import { SHOWCASE_NODES } from './showcase';
import {
  buildView,
  cameraFocus,
  easeIntoPlayback,
  fitBounds,
  focusOf,
  followShare,
  INTRO_S,
  LEAD_MAX_M,
  leadOf,
  MAX_BUILD_SCALE,
  MIN_PLAYBACK_SCALE,
  playbackCamera,
  poseOf,
  showcaseView,
} from './view';

const cameraFocusOf = (playback: Playback): Point => cameraFocus()(playback);

const uniform = (size: number): Insets => ({ top: size, right: size, bottom: size, left: size });
const barred = (margin: number): Insets => ({ ...uniform(margin), bottom: 80 + margin });

const box = [
  { x: 0, y: 0 },
  { x: 10, y: 5 },
];

describe('fitBounds', () => {
  it('maps the world bounds into the screen inside the margin, y flipped', () => {
    const view = fitBounds(box, { width: 120, height: 70 }, uniform(10));
    expect(view.scale).toBe(10);
    expect(view.toScreen({ x: 0, y: 5 })).toEqual({ x: 10, y: 10 });
    expect(view.toScreen({ x: 10, y: 0 })).toEqual({ x: 110, y: 60 });
  });

  it('uses the tighter axis so the whole track stays visible', () => {
    expect(fitBounds(box, { width: 1000, height: 70 }, uniform(10)).scale).toBe(10);
  });

  it('handles a degenerate, flat track without dividing by zero', () => {
    const view = fitBounds(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
      { width: 100, height: 100 },
      uniform(10),
    );
    expect(Number.isFinite(view.scale)).toBe(true);
  });

  it('handles a single point without dividing by zero', () => {
    expect(Number.isFinite(fitBounds([{ x: 1, y: 1 }], { width: 100, height: 100 }, uniform(10)).scale)).toBe(true);
  });

  it('never returns a negative scale on a tiny screen', () => {
    expect(fitBounds(box, { width: 10, height: 10 }, uniform(10)).scale).toBe(0);
  });

  it('fits into the area left by uneven insets', () => {
    const view = fitBounds(box, { width: 130, height: 100 }, { top: 30, right: 10, bottom: 20, left: 20 });
    expect(view.toScreen({ x: 0, y: 5 })).toEqual({ x: 20, y: 30 });
    expect(view.toScreen({ x: 10, y: 0 })).toEqual({ x: 120, y: 80 });
  });

  it.each([
    ['ultra-wide', { width: 2400, height: 1080 }],
    ['4:3 tablet', { width: 1024, height: 768 }],
    ['square', { width: 800, height: 800 }],
    ['portrait', { width: 400, height: 900 }],
  ])('keeps the track inside the margin on a %s screen, touching one far edge', (_name, screen) => {
    const view = fitBounds(box, screen, uniform(10));
    const topLeft = view.toScreen({ x: 0, y: 5 });
    const bottomRight = view.toScreen({ x: 10, y: 0 });
    expect(topLeft).toEqual({ x: 10, y: 10 });
    expect(bottomRight.x).toBeLessThanOrEqual(screen.width - 10);
    expect(bottomRight.y).toBeLessThanOrEqual(screen.height - 10);
    expect(Math.min(screen.width - 10 - bottomRight.x, screen.height - 10 - bottomRight.y)).toBeCloseTo(0);
  });
});

const phone = { width: 844, height: 390 };
const CRASH_PIECES = ['curve-down', 'curve-down', 'curve-down', 'curve-down'] as const;
const nodesOf = (...pieces: PieceKind[]): ReturnType<typeof buildTrack> => buildTrack({ ...TRACK_START, pieces });
const runOf = (pieces: readonly PieceKind[]): DraftRun => {
  const run = rideDraft({ pieces });
  if (!run) throw new Error('expected a run');
  return run;
};
const straights = (count: number): PieceKind[] => Array.from({ length: count }, (): PieceKind => 'straight');

describe('buildView', () => {
  it.each([
    [568, 320],
    [640, 360],
    [844, 390],
    [915, 412],
  ])('keeps every hat of the deck rider below the HUD strip on every level at %i x %i', (width, height) => {
    const screen = { width, height };
    const layout = hudLayout(screen, uniform(0));
    const insets = worldInsets('build', layout, 24);
    for (const world of WORLDS) {
      for (const level of world.levels) {
        const { start } = levelContext(world, level);
        for (const pieces of [[], level.reference]) {
          const nodes = buildTrack({ ...start, pieces });
          const [first] = nodes;
          if (!first) throw new Error('no start');
          for (const head of Object.keys(HATS)) {
            const hatTop = deckHeadTop({ ...DEFAULT_LOOK, head });
            const view = buildView(nodes, screen, insets, layout.topBar.height, hatTop);
            const top = view.toScreen(first).y - deckHeadroom(first, view.scale, hatTop);
            expect(top, `${level.id} ${head}`).toBeGreaterThanOrEqual(layout.topBar.height);
          }
        }
      }
    }
  });

  it.each([
    ['empty', nodesOf()],
    ['one piece', nodesOf('straight')],
    ['demo', buildTrack(DEMO_TRACK)],
    ['full draft', nodesOf(...straights(MAX_PIECES))],
  ])(
    'shows the whole %s track, the tower with its ladder and rail, and the sandbox with its flag above the bar',
    (_name, nodes) => {
      for (const screen of [phone, { width: 390, height: 844 }]) {
        const view = buildView(nodes, screen, barred(16));
        for (const point of [...sceneExtent(nodes), { x: 0, y: groundYOf(nodes) }]) {
          const { x, y } = view.toScreen(point);
          expect(x).toBeGreaterThanOrEqual(16 - 1e-6);
          expect(x).toBeLessThanOrEqual(screen.width - 16 + 1e-6);
          expect(y).toBeGreaterThanOrEqual(16 - 1e-6);
          expect(y).toBeLessThanOrEqual(screen.height - 80 - 16 + 1e-6);
        }
      }
    },
  );

  it.each(['w1-l01', 'w1-l08', 'w2-l09'])(
    'fits the tower, ladder, rail, track end and sandbox of %s inside the margin at 640 and 844 dp wide',
    (id) => {
      const world = WORLDS.find((w) => w.levels.some((l) => l.id === id));
      const level = world?.levels.find((l) => l.id === id);
      if (!world || !level) throw new Error(`no level ${id}`);
      const { start } = levelContext(world, level);
      const nodes = buildTrack({ ...start, pieces: level.reference });
      for (const width of [640, 844]) {
        const screen = { width, height: 360 };
        const view = buildView(nodes, screen, barred(16));
        for (const point of sceneExtent(nodes)) {
          const { x, y } = view.toScreen(point);
          expect(x).toBeGreaterThanOrEqual(16 - 1e-6);
          expect(x).toBeLessThanOrEqual(width - 16 + 1e-6);
          expect(y).toBeGreaterThanOrEqual(16 - 1e-6);
          expect(y).toBeLessThanOrEqual(screen.height - 80 - 16 + 1e-6);
        }
      }
    },
  );

  it('does not zoom in wildly on a short track and keeps it centred', () => {
    const view = buildView(nodesOf(), phone, barred(16));
    expect(view.scale).toBe(MAX_BUILD_SCALE);
    expect(buildView(nodesOf('straight'), phone, barred(16)).scale).toBe(MAX_BUILD_SCALE);
    const xs = sceneExtent(nodesOf()).map((p) => view.toScreen(p).x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(phone.width / 2);
  });
});

describe('playbackCamera', () => {
  const focus = { x: 3, y: 4 };
  const short = runOf(['straight', 'straight']);
  const long = runOf(straights(MAX_PIECES));

  it('keeps one static view per run and screen size while the rider is big enough', () => {
    const camera = playbackCamera();
    const view = camera(short, phone, uniform(40), focus);
    expect(view.scale).toBeGreaterThanOrEqual(MIN_PLAYBACK_SCALE);
    expect(camera(short, { ...phone }, uniform(40), { x: 0, y: 0 })).toBe(view);
    expect(camera(short, { width: 915, height: 412 }, uniform(40), focus)).not.toBe(view);
    expect(camera(runOf(['straight']), phone, uniform(40), focus)).not.toBe(view);
    const cached = camera(short, phone, uniform(40), focus);
    expect(camera(short, phone, barred(40), focus)).not.toBe(cached);
  });

  it('keeps the seated rider and the ground on screen on a very short track', () => {
    const run = runOf(['straight']);
    const nodes = run.nodes;
    const view = playbackCamera()(run, phone, uniform(40), focus);
    expect(view.scale).toBe(MAX_BUILD_SCALE);
    const head = view.toScreen({ x: 0, y: 10 + RIDER_HEIGHT });
    const ground = view.toScreen({ x: 0, y: groundYOf(nodes) });
    expect(head.y).toBeGreaterThanOrEqual(40);
    expect(ground.y).toBeLessThanOrEqual(phone.height - 40);
  });

  it('includes the flight arc and rider headroom in the static camera bounds', () => {
    const ride = runOf(DEMO_TRACK.pieces);
    const camera = playbackCamera();
    const flight = ride.ride.samples.filter((sample) =>
      ride.ride.hops.some((hop) => sample.t >= hop.takeoffT && sample.t <= hop.landingT),
    );
    expect(flight.length).toBeGreaterThan(1);
    for (const sample of flight) {
      const riderFocus = seatedPose(sample, sample.heading).torso;
      const view = camera(ride, phone, uniform(40), riderFocus);
      for (const point of [
        { x: sample.x, y: sample.y },
        { x: sample.x, y: sample.y + RIDER_HEIGHT },
      ]) {
        const { x, y } = view.toScreen(point);
        expect(x).toBeGreaterThanOrEqual(40 - 1e-6);
        expect(x).toBeLessThanOrEqual(phone.width - 40 + 1e-6);
        expect(y).toBeGreaterThanOrEqual(40 - 1e-6);
        expect(y).toBeLessThanOrEqual(phone.height - 40 + 1e-6);
      }
    }
  });

  it('clamps the zoom on a long track so the rider stays 32 px tall, centred', () => {
    const view = playbackCamera()(long, phone, uniform(40), focus);
    expect(view.scale).toBe(MIN_PLAYBACK_SCALE);
    expect(view.scale * RIDER_HEIGHT).toBeCloseTo(32);
    expect(view.toScreen(focus)).toEqual({ x: 422, y: 195 });
    expect(view.toScreen({ x: 4, y: 5 })).toEqual({ x: 422 + view.scale, y: 195 - view.scale });
  });

  it('centres a clamped view on the area between the insets, not on the screen', () => {
    const view = playbackCamera()(long, phone, { top: 70, right: 10, bottom: 90, left: 30 }, focus);
    expect(view.toScreen(focus)).toEqual({ x: 432, y: 185 });
  });
});

describe('handing the camera from the ride to the result', () => {
  const insets = { top: 96, right: 32, bottom: 104, left: 72 };
  const run = runOf(straights(MAX_PIECES));
  const STEP = 1 / 60;
  const probe = { x: 0, y: 0 };

  const frames = (leaveAt: number): { riding: Point[]; result: Point[] } => {
    const camera = playbackCamera();
    const { ride, crash } = run;
    const end = cameraFocusOf(playbackAt(ride, crash, 1000));
    const at = (focus: Point, t: number): Point => camera(run, phone, insets, focus, t).toScreen(probe);
    const riding: Point[] = [];
    const result: Point[] = [];
    let t = 0;
    for (; t < leaveAt; t += STEP) riding.push(at(cameraFocusOf(playbackAt(ride, crash, t)), t));
    for (let i = 0; i < 120; i++, t += STEP) result.push(at(end, t));
    return { riding, result };
  };
  const steps = (points: readonly Point[]): number[] =>
    points.slice(1).map((p, i) => Math.hypot(p.x - (points[i]?.x ?? 0), p.y - (points[i]?.y ?? 0)));

  it('continues from the last ridden frame after a skip at speed instead of snapping to the end focus', () => {
    const { riding, result } = frames(run.ride.time * 0.2);
    const last = riding.at(-1) ?? { x: 0, y: 0 };
    const settled = result.at(-1) ?? { x: 0, y: 0 };
    const gap = Math.hypot(settled.x - last.x, settled.y - last.y);
    const [first] = result;
    expect(gap).toBeGreaterThan(100);
    expect(Math.hypot((first?.x ?? 0) - last.x, (first?.y ?? 0) - last.y)).toBeLessThan(gap * 0.12);
    expect(Math.max(...steps(result))).toBeLessThan(gap * 0.12);
  });

  it('continues from the last ridden frame when the ride ends by itself', () => {
    const { riding, result } = frames(run.ride.time);
    const last = riding.at(-1) ?? { x: 0, y: 0 };
    const settled = result.at(-1) ?? { x: 0, y: 0 };
    const gap = Math.hypot(settled.x - last.x, settled.y - last.y);
    expect(Math.max(...steps([last, ...result]))).toBeLessThanOrEqual(Math.max(gap * 0.12, 1e-6));
  });
});

describe('following a run', () => {
  const insets = { top: 96, right: 32, bottom: 104, left: 72 };

  it.each<[string, readonly PieceKind[]]>([
    ['demo', DEMO_TRACK.pieces],
    ...(Object.keys(PIECES) as PieceKind[]).map((kind): [string, PieceKind[]] => [
      `full ${kind}`,
      Array.from({ length: MAX_PIECES }, () => kind),
    ]),
  ])('keeps a readable rider on screen for the whole %s run', (_name, pieces) => {
    const run = runOf(pieces);
    const { ride, crash } = run;
    const camera = playbackCamera();
    const end = ride.time + (crash ? crash.crashEnd * 4 : 0) + 1;
    for (let elapsed = 0; elapsed <= end; elapsed += 0.05) {
      const focus = focusOf(playbackAt(ride, crash, elapsed));
      const view = camera(run, phone, insets, focus);
      const { x, y } = view.toScreen(focus);
      expect(view.scale * RIDER_HEIGHT).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(x).toBeGreaterThanOrEqual(insets.left - 1e-6);
      expect(x).toBeLessThanOrEqual(phone.width - insets.right + 1e-6);
      expect(y).toBeGreaterThanOrEqual(insets.top - 1e-6);
      expect(y).toBeLessThanOrEqual(phone.height - insets.bottom + 1e-6);
    }
  });

  it('stays finite on a collapsed screen', () => {
    const run = runOf(DEMO_TRACK.pieces);
    const empty = { width: 0, height: 0 };
    for (const view of [
      buildView(run.nodes, empty, barred(16)),
      playbackCamera()(run, empty, uniform(40), { x: 0, y: 0 }),
    ]) {
      expect(Object.values(view.toScreen({ x: 1, y: 1 })).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('focusOf', () => {
  const run = runOf(CRASH_PIECES);
  const torsoOf = (rider: Point & { heading: number }): Point => seatedPose(rider, rider.heading).torso;

  it('follows the seated torso during the ride', () => {
    const playback = playbackAt(run.ride, run.crash, 0.5);
    expect(playback.phase).toBe('ride');
    expect(focusOf(playback)).toEqual(torsoOf(playback.phase === 'ride' ? playback.rider : { x: 0, y: 0, heading: 0 }));
  });

  it('follows the ragdoll torso during the crash and after it', () => {
    for (const elapsed of [run.ride.time, 1000]) {
      const playback = playbackAt(run.ride, run.crash, elapsed);
      expect(focusOf(playback)).toBe('pose' in playback ? playback.pose?.torso : undefined);
    }
  });

  it('follows the standing torso when the rider lands on their feet', () => {
    const { ride, crash } = runOf(['straight']);
    const playback = playbackAt(ride, crash, 1000);
    const last = ride.samples.at(-1);
    if (!last) throw new Error('expected samples');
    expect(ride.dismount?.result).toBe('landed');
    expect(focusOf(playback)).toEqual(standingPose(last).torso);
  });
});

describe('poseOf', () => {
  it('sits the rider on the track during the ride', () => {
    const { ride, crash } = runOf(DEMO_TRACK.pieces);
    const playback = playbackAt(ride, crash, 0);
    if (playback.phase !== 'ride') throw new Error('expected the ride');
    expect(poseOf(playback)).toEqual(seatedPose(playback.rider, playback.rider.heading));
  });
});

describe('buildView headroom for the deck rider', () => {
  const w2 = WORLDS[1];
  const level = w2?.levels[8];
  if (!w2 || !level?.reference) throw new Error('no tall reference track');
  const tall = buildTrack({ ...levelContext(w2, level).start, pieces: level.reference });
  const short = buildTrack({ ...TRACK_START, pieces: ['straight'] });
  const sizes = [
    { width: 640, height: 360 },
    { width: 844, height: 390 },
  ];
  const headTop = (view: ReturnType<typeof buildView>, nodes: typeof tall): number => {
    const [start] = nodes;
    if (!start) throw new Error('no start node');
    return view.toScreen(start).y - deckHeadroom(start, view.scale);
  };
  const framed = (
    nodes: typeof tall,
    size: (typeof sizes)[number],
    reserve: boolean,
  ): { hud: number; view: ReturnType<typeof buildView> } => {
    const layout = hudLayout(size, uniform(0), level.pieces ?? w2.pieces);
    const insets = worldInsets('build', layout, 24);
    const hud = layout.topBar.height;
    return { hud, view: buildView(nodes, size, insets, reserve ? hud : Number.NEGATIVE_INFINITY) };
  };

  it.each(sizes)('keeps the helmet of a tall track below the top strip at $width x $height', (size) => {
    const { view: plain, hud } = framed(tall, size, false);
    expect(headTop(plain, tall)).toBeLessThan(hud);
    expect(headTop(framed(tall, size, true).view, tall)).toBeGreaterThanOrEqual(hud);
  });

  it.each(sizes)('leaves a view where the head fits untouched at $width x $height', (size) => {
    const plain = framed(short, size, false).view;
    const reserved = framed(short, size, true).view;
    expect(reserved.scale).toBe(plain.scale);
    expect(short.map(reserved.toScreen)).toEqual(short.map(plain.toScreen));
  });
});

describe('showcaseView', () => {
  const region = { x: 340, y: 8, width: 496, height: 342 };
  const horizon = 350;
  const view = showcaseView(SHOWCASE_NODES, region, horizon);
  const screenPoints = sceneExtent(SHOWCASE_NODES).map(view.toScreen);

  it('stands the ground of the slide on the horizon', () => {
    expect(view.toScreen({ x: 0, y: groundYOf(SHOWCASE_NODES) }).y).toBeCloseTo(horizon, 9);
  });

  it('keeps the tower, the slide, the sandbox and the seated rider inside the region, centred across it', () => {
    const xs = screenPoints.map((p) => p.x);
    expect(Math.min(...xs) - region.x).toBeCloseTo(region.x + region.width - Math.max(...xs), 6);
    const [start] = SHOWCASE_NODES;
    if (!start) throw new Error('no start');
    const helmet = view.toScreen(start).y - deckHeadroom(start, view.scale);
    expect(helmet).toBeGreaterThanOrEqual(region.y - 1e-6);
  });

  it('never zooms in beyond the build view', () => {
    expect(showcaseView(SHOWCASE_NODES, { x: 0, y: 0, width: 5000, height: 3000 }, 3000).scale).toBe(MAX_BUILD_SCALE);
  });
});

describe('camera lead', () => {
  const run = runOf(DEMO_TRACK.pieces);
  const sampleAt = (speed: number): Playback => {
    const [first] = run.ride.samples;
    if (!first) throw new Error('expected samples');
    return { phase: 'ride', rider: { ...first, speed } };
  };

  it('is zero at rest and grows with the speed', () => {
    expect(leadOf(sampleAt(0))).toBe(0);
    expect(leadOf(sampleAt(4))).toBeCloseTo(0.96);
    expect(leadOf(sampleAt(8))).toBeGreaterThan(leadOf(sampleAt(4)));
  });

  it('is capped at 2.6 m', () => {
    expect(leadOf(sampleAt(100))).toBe(LEAD_MAX_M);
    expect(LEAD_MAX_M).toBe(2.6);
  });

  it('is zero once the ride is over', () => {
    expect(leadOf(playbackAt(run.ride, run.crash, 1000))).toBe(0);
  });

  it('shifts the focus ahead of the torso along x only', () => {
    const playback = sampleAt(100);
    const torso = focusOf(playback);
    expect(cameraFocusOf(playback)).toEqual({ x: torso.x + LEAD_MAX_M, y: torso.y });
  });
});

describe('camera following', () => {
  const long = runOf(straights(MAX_PIECES));
  const ahead = (x: number): Point => ({ x, y: 4 });

  it('covers the same share of the way over one second at any frame rate', () => {
    const steps = (n: number): number => {
      let left = 1;
      for (let i = 0; i < n; i += 1) left *= 1 - followShare(0.09, 1 / n);
      return 1 - left;
    };
    expect(steps(30)).toBeCloseTo(steps(60));
    expect(steps(144)).toBeCloseTo(steps(60));
  });

  it('eases towards the focus instead of jumping, and reaches the same view at any frame rate', () => {
    const run = (frames: number): number => {
      const camera = playbackCamera();
      camera(long, phone, uniform(40), ahead(0), 0);
      let view = camera(long, phone, uniform(40), ahead(20), 0.001);
      for (let i = 1; i <= frames; i += 1) view = camera(long, phone, uniform(40), ahead(20), 0.001 + i / frames);
      return view.toScreen(ahead(20)).x;
    };
    const first = playbackCamera();
    first(long, phone, uniform(40), ahead(0), 0);
    const step = first(long, phone, uniform(40), ahead(20), 1 / 60);
    expect(step.toScreen(ahead(20)).x).toBeGreaterThan(422 + 20 * MIN_PLAYBACK_SCALE * 0.5);
    expect(run(30)).toBeCloseTo(run(60), 0);
  });

  it('does not let one long frame jump the whole way to the focus', () => {
    const camera = playbackCamera();
    camera(long, phone, uniform(40), ahead(0), 0);
    const view = camera(long, phone, uniform(40), ahead(20), 5);
    expect(view.toScreen(ahead(20)).x).toBeGreaterThan(422 + 20 * MIN_PLAYBACK_SCALE * 0.1);
  });

  it('starts again from the target when the clock goes back', () => {
    const camera = playbackCamera();
    camera(long, phone, uniform(40), ahead(0), 5);
    expect(camera(long, phone, uniform(40), ahead(20), 0).toScreen(ahead(20)).x).toBe(422);
  });
});

describe('the end of a ride', () => {
  it.each<[string, PieceKind[]]>([
    ['short', ['straight', 'straight']],
    ['long', straights(MAX_PIECES)],
  ])('shows the sandbox and the flag on a %s track', (_name, pieces) => {
    const run = runOf(pieces);
    const insets = { top: 96, right: 32, bottom: 104, left: 72 };
    const playback = playbackAt(run.ride, run.crash, 1000);
    const view = playbackCamera()(run, phone, insets, cameraFocusOf(playback));
    for (const point of [{ x: sandboxSpan(run.nodes).left, y: groundYOf(run.nodes) }, flagPoint(run.nodes)]) {
      const { x } = view.toScreen(point);
      expect(x).toBeGreaterThanOrEqual(insets.left - 1e-6);
      expect(x).toBeLessThanOrEqual(phone.width - insets.right + 1e-6);
    }
  });
});

describe('the frame between building, riding and the result', () => {
  const layout = hudLayout(phone, { top: 0, right: 0, bottom: 0, left: 0 });
  const buildInsets = worldInsets('build', layout, 24);
  const playInsets = worldInsets('playing', layout, 24);
  const ahead = (x: number): Point => ({ x, y: 4 });
  const sample = (view: { toScreen: (p: Point) => Point }, run: DraftRun): Point[] =>
    [...run.nodes, ...run.ride.samples.filter((_, i) => i % 20 === 0)].map((p) => view.toScreen(p));

  it.each<[string, readonly PieceKind[]]>([
    ['short', ['straight', 'straight']],
    ['demo', DEMO_TRACK.pieces],
    ['long', straights(MAX_PIECES)],
  ])('starts the ride on the frame the builder saw and ends in the playback camera on a %s track', (_name, pieces) => {
    const run = runOf(pieces);
    const built = buildView(run.nodes, phone, buildInsets, layout.topBar.height);
    const followed = playbackCamera()(run, phone, playInsets, cameraFocusOf(playbackAt(run.ride, run.crash, 0)), 0);
    const [anchor] = run.nodes;
    if (!anchor) throw new Error('expected nodes');
    const first = easeIntoPlayback(built, followed, anchor, 0);
    expect(first.scale).toBeCloseTo(built.scale);
    sample(first, run).forEach((p, i) => {
      expect(p.x).toBeCloseTo(sample(built, run)[i]?.x ?? NaN, 6);
      expect(p.y).toBeCloseTo(sample(built, run)[i]?.y ?? NaN, 6);
    });
    expect(easeIntoPlayback(built, followed, anchor, INTRO_S)).toBe(followed);
    expect(easeIntoPlayback(built, followed, anchor, INTRO_S + 3)).toBe(followed);
  });

  it('moves between the two frames in steps of a few pixels, never in a jump', () => {
    const run = runOf(DEMO_TRACK.pieces);
    const built = buildView(run.nodes, phone, buildInsets, layout.topBar.height);
    const followed = playbackCamera()(run, phone, playInsets, cameraFocusOf(playbackAt(run.ride, run.crash, 0)), 0);
    const [anchor] = run.nodes;
    if (!anchor) throw new Error('expected nodes');
    const probe = run.nodes.at(-1) ?? anchor;
    let previous = built.toScreen(probe);
    for (let t = 1 / 60; t <= INTRO_S + 1 / 60; t += 1 / 60) {
      const now = easeIntoPlayback(built, followed, anchor, t).toScreen(probe);
      expect(Math.hypot(now.x - previous.x, now.y - previous.y)).toBeLessThan(
        (Math.hypot(
          followed.toScreen(probe).x - built.toScreen(probe).x,
          followed.toScreen(probe).y - built.toScreen(probe).y,
        ) +
          1) /
          10,
      );
      previous = now;
    }
  });

  it('eases for half a second: still between the frames just before, in the playback camera from then on', () => {
    const run = runOf(DEMO_TRACK.pieces);
    const built = buildView(run.nodes, phone, buildInsets, layout.topBar.height);
    const followed = playbackCamera()(run, phone, playInsets, cameraFocusOf(playbackAt(run.ride, run.crash, 0)), 0);
    const [anchor] = run.nodes;
    if (!anchor) throw new Error('expected nodes');
    expect(INTRO_S).toBe(0.5);
    expect(easeIntoPlayback(built, followed, anchor, 0.49)).not.toBe(followed);
    expect(easeIntoPlayback(built, followed, anchor, 0.5)).toBe(followed);
    const middle = easeIntoPlayback(built, followed, anchor, 0.25);
    expect(middle.scale).toBeCloseTo((built.scale + followed.scale) / 2, 6);
  });

  it('does not ease without a frame to start from', () => {
    const run = runOf(['straight']);
    const followed = playbackCamera()(run, phone, playInsets, { x: 0, y: 0 }, 0);
    expect(easeIntoPlayback(undefined, followed, { x: 0, y: 0 }, 0)).toBe(followed);
  });

  it('keeps the follow state when the ragdoll answer replaces the run during the ride', () => {
    const run = runOf(straights(MAX_PIECES));
    const same = playbackCamera();
    const answered = playbackCamera();
    for (const camera of [same, answered]) {
      camera(run, phone, playInsets, ahead(0), 0);
      camera(run, phone, playInsets, ahead(20), 0.2);
    }
    const kept = same(run, phone, playInsets, ahead(20), 0.22).toScreen(ahead(20));
    const replaced = answered({ ...run }, phone, playInsets, ahead(20), 0.22).toScreen(ahead(20));
    expect(replaced.x).toBeCloseTo(kept.x, 6);
    expect(replaced.y).toBeCloseTo(kept.y, 6);
  });

  it('holds the frame from the end of a ride to the result within a pixel and a half', () => {
    for (const pieces of [straights(MAX_PIECES), ['straight', 'straight'] as PieceKind[]]) {
      const run = runOf(pieces);
      const { ride, crash } = run;
      const camera = playbackCamera();
      const end = ride.time + (crash ? crash.crashEnd + SLOWMO_WINDOW / SLOWMO_SPEED : 0) + 0.8;
      let last: ReturnType<typeof playbackCamera> extends (...a: never[]) => infer V ? V : never = camera(
        run,
        phone,
        playInsets,
        cameraFocusOf(playbackAt(ride, crash, 0)),
        0,
      );
      for (let t = 0; t <= end; t += 1 / 60) {
        last = camera(run, phone, playInsets, cameraFocusOf(playbackAt(ride, crash, t)), t);
      }
      const settled = camera(run, phone, playInsets, cameraFocusOf(playbackAt(ride, crash, Infinity)));
      const probe = ride.samples.at(-1) ?? { x: 0, y: 0 };
      const a = last.toScreen(probe);
      const b = settled.toScreen(probe);
      expect(last.scale).toBe(settled.scale);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1.5);
    }
  });
});
