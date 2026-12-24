import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  DEMO_TRACK,
  PIECES,
  groundYOf,
  levelContext,
  MAX_PIECES,
  playbackAt,
  rideDraft,
  RIDER_HEIGHT,
  seatedPose,
  standingPose,
  TRACK_START,
  type DraftRun,
  type PieceKind,
  type Point,
} from '../../core';
import { WORLDS } from '../../content/worlds';
import type { Insets } from '../../platform/safeArea';
import { hudLayout, worldInsets } from './layout';
import { deckHeadroom } from './riderPose';
import { sceneExtent } from './stageProps';
import { SHOWCASE_NODES } from './showcase';
import {
  buildView,
  fitBounds,
  focusOf,
  MAX_BUILD_SCALE,
  MIN_PLAYBACK_SCALE,
  playbackCamera,
  poseOf,
  showcaseView,
} from './view';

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
