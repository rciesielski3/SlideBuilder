import { describe, expect, it, vi } from 'vitest';
import { themeOf } from '../content/themes';
import {
  addPiece,
  buildTrack,
  emptyDraft,
  groundYOf,
  MAX_PIECES,
  PIECES,
  TRACK_START,
  type PieceKind,
  type TrackNode,
} from '../core';
import { DEPTH } from './backdrop';
import { drawButtons, drawCountPill } from './drawHud';
import {
  paintCeiling,
  paintLode,
  paintPlane,
  paintProps,
  paintTower,
  paintTrackBack,
  paintTrackFront,
} from './paintBackdrop';
import { paintPreview } from './paintPreview';
import { RIDER_DEPTH } from './rider';
import { paintCalls, recordCalls, testSession, type PaintCall } from './testFixtures';
import { CAVE, css, PALETTE } from './theme';
import { faded } from './ui/face';
import { greyscale, mix } from './utils/colour';
import { hudLayout, worldInsets } from './utils/layout';
import { CEILING, LODE, PLANES, type PlaneId } from './utils/planes';
import { prepareRide } from './utils/prepareRide';
import { RAIL, SLEEPER_GAP, sleeperDistance, sleepersOf, type Sleeper } from './utils/rail';
import { FLAG_HEIGHT_M, supportOf } from './utils/stageProps';
import { towerBox } from './utils/tower';
import { trackBox } from './utils/trackLayer';
import { buildView, MAX_BUILD_SCALE, playbackCamera, type ViewTransform } from './utils/view';

vi.mock('phaser', () => ({
  Math: {
    Vector2: class {
      constructor(
        readonly x: number,
        readonly y: number,
      ) {}
    },
  },
}));

const theme = themeOf('mine');
const KINDS = Object.keys(PIECES) as PieceKind[];

const TRACKS: readonly (readonly PieceKind[])[] = [
  ...KINDS.map((kind) => [kind]),
  ...KINDS.flatMap((a) => KINDS.map((b) => [a, b])),
  ...KINDS.flatMap((a) => KINDS.map((b) => [a, b, a, b, a, b])),
  ...KINDS.map((kind) => Array<PieceKind>(MAX_PIECES).fill(kind)),
  ['curve-down', 'curve-down', 'bump', 'bump', 'curve-up', 'curve-up', 'curve-up', 'bump', 'curve-down', 'bump'],
];
// from the fit of the steepest 12 piece track on the smallest phone to closer than the camera ever goes
const SCALES = [2.5, 7, 17, 30, MAX_BUILD_SCALE, 96];

const nodesOf = (pieces: readonly PieceKind[]): TrackNode[] => buildTrack({ ...TRACK_START, pieces });
const boxOf = (nodes: readonly TrackNode[], scale: number): ReturnType<typeof trackBox> =>
  trackBox(nodes, groundYOf(nodes), scale);
const front = (nodes: readonly TrackNode[], scale: number): PaintCall[] =>
  paintCalls(paintTrackFront(theme, nodes, [], boxOf(nodes, scale), scale));
const back = (nodes: readonly TrackNode[], scale: number): PaintCall[] =>
  paintCalls(paintTrackBack(theme, nodes, supportOf(nodes), boxOf(nodes, scale), scale));

interface Dot {
  readonly x: number;
  readonly y: number;
}

/** The ride line in the dp of the track image. */
const rideLine = (nodes: readonly TrackNode[], scale: number): Dot[] => {
  const box = boxOf(nodes, scale);
  return nodes.map((n) => ({ x: (n.x - box.left) * scale, y: (box.top - n.y) * scale }));
};

/** How far a point lies under the ride line, negative above it; past an end it is measured from that end. */
const depthUnder = (line: readonly Dot[], p: Dot): number => nearest(line, p).depth;

const pastTheEnd = (line: readonly Dot[], p: Dot): boolean => nearest(line, p).pastTheEnd;

const nearest = (line: readonly Dot[], p: Dot): { depth: number; pastTheEnd: boolean } => {
  let best = { distance: Number.POSITIVE_INFINITY, side: 1, pastTheEnd: false };
  line.slice(1).forEach((b, i) => {
    const a = line[i] ?? b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const k = Math.max(0, Math.min(1, along));
    const distance = Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy);
    if (distance < best.distance) {
      const side = Math.sign(dx * (p.y - a.y) - dy * (p.x - a.x)) || 1;
      best = { distance, side, pastTheEnd: along > 1 && i === line.length - 2 };
    }
  });
  return { depth: best.distance * best.side, pastTheEnd: best.pastTheEnd };
};

interface Stroke {
  readonly points: readonly Dot[];
  readonly width: number;
  readonly cap: string;
  readonly colour: unknown;
}

const strokesOf = (calls: readonly PaintCall[]): Stroke[] => {
  let points: Dot[] = [];
  return calls.flatMap(({ name, args: [x = 0, y = 0], width, cap, stroke }) => {
    if (name === 'beginPath') points = [];
    if (name === 'moveTo' || name === 'lineTo') points.push({ x, y });
    return name === 'stroke' && points.length > 0 ? [{ points, width, cap, colour: stroke }] : [];
  });
};

/** Points on the edge of the ink of a stroke: all round its middle line if round, at its corners if butt. */
const inkOf = ({ points, width, cap }: Stroke): Dot[] =>
  points.slice(1).flatMap((b, i) => {
    const a = points[i] ?? b;
    const half = width / 2;
    if (cap === 'round') {
      return [a, b].flatMap((end) => [
        { x: end.x - half, y: end.y },
        { x: end.x + half, y: end.y },
        { x: end.x, y: end.y - half },
        { x: end.x, y: end.y + half },
      ]);
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const n = { x: (-(b.y - a.y) / length) * half, y: ((b.x - a.x) / length) * half };
    return [a, b].flatMap((end) => [1, -1].map((side) => ({ x: end.x + side * n.x, y: end.y + side * n.y })));
  });

/** The least depth any ink of a stroke reaches. */
const topOf = (line: readonly Dot[], stroke: Stroke): number => {
  const { points, width, cap } = stroke;
  if (cap !== 'round') return Math.min(...inkOf(stroke).map((p) => depthUnder(line, p)));
  return Math.min(
    ...points.slice(1).flatMap((b, i) => {
      const a = points[i] ?? b;
      return [0, 0.25, 0.5, 0.75, 1].map(
        (k) => depthUnder(line, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }) - width / 2,
      );
    }),
  );
};

describe('the rail track', () => {
  it('is one light rail inside an ink outline, drawn over its sleepers, without walls or clamps', () => {
    const strokes = strokesOf(front(nodesOf(['bump', 'curve-down']), 40));
    const rail = strokes.slice(-2);
    expect(rail.map(({ width, colour }) => [width, colour])).toEqual([
      [RAIL.width, css(PALETTE.ink)],
      [RAIL.core, css(theme.slide)],
    ]);
    expect(strokes.slice(0, -2).every(({ points, cap }) => points.length === 2 && cap === 'butt')).toBe(true);
    expect(strokes.length).toBeGreaterThan(2);
  });

  it.each(TRACKS.map((pieces) => [pieces.join(' '), pieces] as const))(
    'puts its top on the ride line and nothing above it: %s',
    (_name, pieces) => {
      const nodes = nodesOf(pieces);
      for (const scale of SCALES) {
        const line = rideLine(nodes, scale);
        const strokes = strokesOf(front(nodes, scale));
        for (const stroke of strokes) expect(topOf(line, stroke)).toBeGreaterThanOrEqual(-0.1);
        const outline = strokes.at(-2);
        if (!outline) throw new Error('no rail');
        expect(topOf(line, outline)).toBeLessThanOrEqual(0.1);
      }
    },
  );

  // the builder refuses a piece that would turn the track back
  const BUILDABLE = TRACKS.filter(
    (pieces) => pieces.reduce((draft, kind) => addPiece(draft, kind), emptyDraft).pieces.length === pieces.length,
  );

  it.each(BUILDABLE.map((pieces) => [pieces.join(' '), pieces] as const))(
    'keeps the post under the lowest node below the ride line: %s',
    (_name, pieces) => {
      const nodes = nodesOf(pieces);
      for (const scale of SCALES) {
        const rect = back(nodes, scale).find((c) => c.name === 'strokeRect');
        const [x = 0, y = 0, width = 0] = rect?.args ?? [];
        const outline = 1;
        const line = rideLine(nodes, scale);
        for (const corner of [x - outline, x + width + outline]) {
          const point = { x: corner, y: y - outline };
          // past the end there is no rail to stay under, only the node the post stands under
          if (pastTheEnd(line, point)) expect(point.y).toBeGreaterThanOrEqual(line.at(-1)?.y ?? Number.NaN);
          else expect(depthUnder(line, point)).toBeGreaterThanOrEqual(-0.1);
        }
      }
    },
  );

  it('has no far wall', () => {
    expect(strokesOf(back(nodesOf(['straight', 'bump']), 40))).toEqual([]);
  });
});

describe('sleepers', () => {
  const spotsOf = (nodes: readonly TrackNode[], scale: number): ReturnType<typeof sleepersOf> =>
    sleepersOf(rideLine(nodes, scale), scale);

  it.each(TRACKS.map((pieces) => [pieces.join(' '), pieces] as const))(
    'never come closer than the gap, on any zoom: %s',
    (_name, pieces) => {
      for (const scale of SCALES) {
        const { width, spots } = spotsOf(nodesOf(pieces), scale);
        spots.forEach((a, i) => {
          for (const b of spots.slice(i + 1)) {
            expect(sleeperDistance(a, b)).toBeGreaterThanOrEqual(width + 2 * RAIL.sleeperInk + SLEEPER_GAP - 1e-9);
          }
        });
      }
    },
  );

  it('start inside the rail and show only below it', () => {
    const nodes = nodesOf(['straight', 'curve-up']);
    const line = rideLine(nodes, 40);
    for (const { from, to } of spotsOf(nodes, 40).spots) {
      expect(depthUnder(line, from)).toBeLessThan(RAIL.width);
      expect(depthUnder(line, from)).toBeGreaterThan(0);
      expect(depthUnder(line, to)).toBeGreaterThan(RAIL.width + 2);
    }
  });

  it('get smaller and closer as the camera zooms out, down to a least size', () => {
    const nodes = nodesOf(Array<PieceKind>(4).fill('straight'));
    const at = (scale: number): { width: number; length: number; pitch: number } => {
      const { width, spots } = spotsOf(nodes, scale);
      const [a, b] = spots as [Sleeper, Sleeper];
      return {
        width,
        length: Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y),
        pitch: Math.hypot(b.from.x - a.from.x, b.from.y - a.from.y),
      };
    };
    const [near, far, further] = [at(48), at(30), at(12)];
    for (const key of ['width', 'length', 'pitch'] as const) expect(far[key]).toBeLessThan(near[key]);
    expect(at(7).width).toBe(further.width);
  });

  it.each(KINDS.flatMap((a) => KINDS.map((b) => [a, b] as const)))(
    'stay apart and countable on a 12 piece track of %s and %s on the smallest phone',
    (a, b) => {
      const nodes = nodesOf(Array.from({ length: MAX_PIECES }, (_, i) => (i % 2 ? b : a)));
      const screen = { width: 568, height: 320 };
      const layout = hudLayout(screen, { top: 0, right: 0, bottom: 0, left: 0 });
      const { scale } = buildView(nodes, screen, worldInsets('build', layout, 24), layout.topBar.height);
      const { spots } = spotsOf(nodes, scale);
      // the gap holds by construction; this says the track still reads as sleepers along its whole length
      expect(spots.length).toBeGreaterThanOrEqual(Math.floor(((nodes.at(-1)?.distance ?? 0) * scale) / 24));
    },
  );

  it.each(SCALES)('stay inside the track image at scale %s, steep ends included', (scale) => {
    for (const pieces of TRACKS) {
      const nodes = nodesOf(pieces);
      const box = boxOf(nodes, scale);
      for (const { x, y } of strokesOf(front(nodes, scale)).flatMap(inkOf)) {
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(box.width);
        expect(y).toBeLessThanOrEqual(box.height);
      }
    }
  });
});

describe('the buffer', () => {
  const nodes = nodesOf(['straight', 'curve-down']);
  const painted = back(nodes, 40);

  it('stands at the last node, turned with the rail, in the red of the theme', () => {
    const end = rideLine(nodes, 40).at(-1);
    expect(painted.find((c) => c.name === 'translate')?.args).toEqual([end?.x, end?.y]);
    expect(painted.find((c) => c.name === 'rotate')?.args).toEqual([-(nodes.at(-1)?.heading ?? 0)]);
    expect(painted.find((c) => c.name === 'fill')?.fill).toBe(css(theme.rail?.buffer ?? 0));
  });

  it('is behind every figure of the rider, so nobody passes through it', () => {
    expect(front(nodes, 40).filter((c) => c.name === 'roundRect')).toEqual([]);
    expect(painted.filter((c) => c.name === 'roundRect')).toHaveLength(1);
    for (const depth of Object.values(RIDER_DEPTH)) expect(depth).toBeGreaterThan(DEPTH.trackBack);
  });

  it.each(SCALES)('is painted whole inside the track image at scale %s', (scale) => {
    const outline = 1.25;
    for (const pieces of TRACKS) {
      const track = nodesOf(pieces);
      const box = boxOf(track, scale);
      const calls = back(track, scale);
      const argsOf = (name: string): readonly number[] => calls.find((c) => c.name === name)?.args ?? [];
      const [atX = 0, atY = 0] = argsOf('translate');
      const [turn = 0] = argsOf('rotate');
      const [x = 0, y = 0, width = 0, height = 0] = argsOf('roundRect');
      expect(width).toBeGreaterThan(0);
      for (const [px, py] of [
        [x, y],
        [x + width, y],
        [x, y + height],
        [x + width, y + height],
      ] as const) {
        const screenX = atX + px * Math.cos(turn) - py * Math.sin(turn);
        const screenY = atY + px * Math.sin(turn) + py * Math.cos(turn);
        expect(Math.min(screenX, screenY) - outline).toBeGreaterThanOrEqual(0);
        expect(screenX + outline).toBeLessThanOrEqual(box.width);
        expect(screenY + outline).toBeLessThanOrEqual(box.height);
      }
    }
  });

  it('is not there before the first piece is laid', () => {
    expect(back(nodesOf([]), 40).filter((c) => c.name === 'roundRect')).toEqual([]);
  });
});

const plane = (id: PlaneId): { spec: (typeof PLANES)[number]; painted: PaintCall[] } => {
  const spec = PLANES.find((p) => p.id === id);
  if (!spec) throw new Error(`no plane ${id}`);
  return { spec, painted: paintCalls(paintPlane(theme, spec)) };
};

const channels = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
// relative luminance of WCAG 2
const luminance = (colour: string): number => {
  const [r = 0, g = 0, b = 0] = channels(colour).map((c) =>
    c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

/** dp above the horizon of everything a plane fills, by the fill colour. */
const fillsOf = (id: PlaneId): { colour: string; low: number; high: number }[] => {
  const { spec, painted } = plane(id);
  let ys: number[] = [];
  return painted.flatMap(({ name, args, fill }) => {
    const [, y = 0] = args;
    if (name === 'beginPath') ys = [];
    if (name === 'moveTo' || name === 'lineTo') ys.push(y);
    if (name === 'quadraticCurveTo') ys.push(y, args[3] ?? 0);
    if (name === 'arc') ys.push(y - (args[2] ?? 0), y + (args[2] ?? 0));
    if (name === 'ellipse') ys.push(y - (args[3] ?? 0), y + (args[3] ?? 0));
    if (name === 'fillRect') ys = [y, y + (args[3] ?? 0)];
    if (name !== 'fill' && name !== 'fillRect') return [];
    return [{ colour: String(fill), low: spec.aboveDp - Math.max(...ys), high: spec.aboveDp - Math.min(...ys) }];
  });
};

const HORIZON_PLANES: readonly PlaneId[] = ['farHills', 'nearHills', 'fence'];
const BRIGHT = [CAVE.crystal, CAVE.crystalShine, CAVE.ore, CAVE.oreShine].map(css);

const roof = (): PaintCall[] => paintCalls(paintCeiling(theme, CEILING.periodDp, CEILING.heightDp));
const lode = (): PaintCall[] => paintCalls(paintLode(theme, LODE.periodDp, LODE.heightDp));

/** Top and bottom of what one call of a painter adds to a shape. */
const reach = ({ name, args }: PaintCall): number[] => {
  const [, y = 0] = args;
  if (name === 'moveTo' || name === 'lineTo') return [y];
  if (name === 'arc') return [y - (args[2] ?? 0), y + (args[2] ?? 0)];
  if (name === 'ellipse') return [y - (args[3] ?? 0), y + (args[3] ?? 0)];
  return [];
};

describe('the cave', () => {
  it('is dark all round: sky, rock and roof', () => {
    const rocks = HORIZON_PLANES.flatMap(fillsOf).map((f) => f.colour);
    const fills = [
      css(theme.sky),
      ...rocks,
      ...roof()
        .filter((c) => c.name === 'fill')
        .map((c) => String(c.fill)),
    ];
    for (const colour of fills) expect(luminance(colour)).toBeLessThan(0.15);
  });

  it('has no light colour, filled or stroked, on the rock and roof above the horizon', () => {
    const calls = [...HORIZON_PLANES.flatMap((id) => plane(id).painted), ...roof()];
    const used = calls.flatMap(({ name, fill, stroke }) => {
      if (name === 'fill' || name === 'fillRect') return [String(fill)];
      return name === 'stroke' ? [String(stroke)] : [];
    });
    expect(used.length).toBeGreaterThan(3);
    for (const colour of used.filter((c) => c !== css(PALETTE.ink))) expect(luminance(colour)).toBeLessThan(0.3);
  });

  it('has its crystals and ore in the strip in the ground, under the horizon', () => {
    expect(
      new Set(
        lode()
          .filter((c) => c.name === 'fill')
          .map((c) => c.fill),
      ),
    ).toEqual(new Set(BRIGHT));
    expect(LODE.dropDp).toBeGreaterThan(0);
    for (const y of lode().flatMap(reach)) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(LODE.heightDp);
    }
  });

  it('has nothing bright above the horizon, on the roof or in the sky', () => {
    for (const { id } of PLANES) {
      for (const { fill } of plane(id).painted) expect(BRIGHT).not.toContain(fill);
    }
    for (const { fill } of roof()) expect(BRIGHT).not.toContain(fill);
  });

  it('has a roof of one seamless tile that stays inside its band', () => {
    const curves = roof()
      .filter((c) => c.name === 'quadraticCurveTo')
      .map((c) => c.args);
    for (const [, cy = 0, , y = 0] of curves) expect(Math.max(cy, y)).toBeLessThanOrEqual(CEILING.heightDp - 1.5);
    const edge = new Map(curves.map(([, , x = 0, y = 0]) => [x.toFixed(3), y]));
    for (const [x, y] of edge) {
      const next = edge.get((Number(x) + CEILING.periodDp).toFixed(3));
      if (next !== undefined) expect(next).toBeCloseTo(y);
    }
  });

  it('has neither roof nor finds in a theme without them', () => {
    const open = themeOf('playground');
    expect(paintCalls(paintCeiling(open, CEILING.periodDp, CEILING.heightDp))).toEqual([]);
    expect(paintCalls(paintLode(open, LODE.periodDp, LODE.heightDp))).toEqual([]);
  });
});

describe('the top row over the cave', () => {
  const SCREENS = [
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
  ];
  const INSETS = [
    { top: 0, right: 0, bottom: 0, left: 0 },
    { top: 0, right: 48, bottom: 0, left: 0 },
    { top: 0, right: 44, bottom: 21, left: 44 },
  ];
  const RIDDEN: readonly (readonly PieceKind[])[] = [[], ...TRACKS];
  const { context } = testSession();
  const runs = RIDDEN.map((pieces) => (pieces.length > 0 ? prepareRide({ pieces: [...pieces] }, context) : undefined));

  it.each(SCREENS.flatMap((screen) => INSETS.map((insets) => [screen, insets] as const)))(
    'never has a bright thing under its goals or buttons, on %j with insets %j',
    (screen, safeArea) => {
      const layout = hudLayout(screen, safeArea);
      const rows = [layout.back, layout.goals, layout.rideGoals, layout.count];
      const rowBottom = Math.max(...rows.map((r) => r.y + r.height));
      const horizonOf = (view: ViewTransform, nodes: readonly TrackNode[]): number =>
        view.toScreen({ x: 0, y: groundYOf(nodes) }).y;
      for (const [i, pieces] of RIDDEN.entries()) {
        const nodes = nodesOf(pieces);
        const built = buildView(nodes, screen, worldInsets('build', layout, 24), layout.topBar.height);
        const views = [built];
        const run = runs[i];
        if (run) {
          const camera = playbackCamera();
          for (const { x, y } of run.ride.samples.filter((_, i) => i % 20 === 0)) {
            views.push(camera(run, screen, worldInsets('playing', layout, 24), { x, y }));
          }
        }
        for (const view of views) {
          const horizon = horizonOf(view, run?.nodes ?? nodes);
          // the finds start under the horizon, so it is enough that the horizon stays under the top row
          expect(horizon).toBeGreaterThanOrEqual(rowBottom);
        }
      }
    },
  );
});

describe('the finish flag against the cave', () => {
  const flag = css(PALETTE.go);
  // everything painted between the horizon and the top of the flag
  const behind = [
    css(theme.sky),
    ...HORIZON_PLANES.flatMap(fillsOf)
      .filter((f) => f.low < FLAG_HEIGHT_M * MAX_BUILD_SCALE && f.high > 0)
      .map((f) => f.colour),
  ];
  const luma = (colour: string): number => {
    const pixel = new Uint8ClampedArray([...channels(colour), 255]);
    greyscale(pixel);
    return pixel[0] ?? 0;
  };

  it('is painted in the colour measured here', () => {
    const fills = paintCalls(paintProps(theme))
      .filter((c) => c.name === 'fill')
      .map((c) => c.fill);
    expect(fills.at(-1)).toBe(flag);
  });

  it('has a contrast of at least 3 to 1 with everything behind it, which greyscale keeps', () => {
    expect(behind.length).toBeGreaterThan(3);
    for (const colour of behind) {
      expect(contrast(flag, colour)).toBeGreaterThanOrEqual(3);
      expect(luma(flag) - luma(colour)).toBeGreaterThan(45);
    }
  });
});

describe('rail piece icons', () => {
  interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }
  const rectsOf = (drawn: readonly unknown[][]): Rect[] =>
    drawn.filter(([name]) => name === 'fillRect').map(([, x, y, width, height]) => ({ x, y, width, height }) as Rect);
  const coloursOf = (drawn: readonly unknown[][]): unknown[] =>
    drawn.flatMap(([name, ...args]) => (name === 'lineStyle' ? [args[1]] : name === 'fillStyle' ? [args[0]] : []));
  const button = (kind: PieceKind, dimmed = false): unknown[][] =>
    recordCalls((gfx) => {
      drawButtons(gfx, [{ id: kind, x: 0, y: 0, width: 64, height: 64 }], {
        isDimmed: () => dimmed,
        pressed: undefined,
        track: theme,
      });
    });
  const pill = recordCalls((gfx) => {
    drawCountPill(gfx, hudLayout({ width: 568, height: 320 }, { top: 0, right: 0, bottom: 0, left: 0 }), false, theme);
  });

  it.each([...KINDS.map((kind) => [`${kind} button`, button(kind)] as const), ['piece counter', pill] as const])(
    'have separate sleepers: %s',
    (_name, drawn) => {
      // the ink of each sleeper is drawn just before its wood
      const inked = rectsOf(drawn).filter((_, i) => i % 2 === 0);
      expect(inked.length).toBeGreaterThanOrEqual(2);
      inked.forEach((rect, i) => {
        const before = inked[i - 1];
        if (before) expect(rect.x - (before.x + before.width)).toBeGreaterThan(1);
      });
    },
  );

  it('draw one rail over the sleepers', () => {
    const drawn = button('bump');
    const lastSleeper = drawn.map(([name]) => name).lastIndexOf('fillRect');
    const lines = drawn.slice(lastSleeper).filter(([name]) => name === 'strokePoints');
    expect(lines).toHaveLength(2);
  });

  it('fade every colour of a disabled piece into the bar', () => {
    const drawn = coloursOf(button('curve-up', true));
    for (const colour of [PALETTE.ink, theme.rail?.sleeper ?? 0]) {
      expect(drawn).toContain(faded(colour));
      expect(drawn).not.toContain(colour);
    }
  });
});

describe('the tower of the cave', () => {
  it('has its post, rungs and deck in the colours of the theme', () => {
    const fills = paintCalls(paintTower(theme, towerBox(2))).map((c) => c.fill);
    for (const colour of [theme.post, theme.rung ?? 0, theme.deck ?? 0]) expect(fills).toContain(css(colour));
  });
});

describe('the world card of the cave', () => {
  const card = { width: 330, height: 180 };
  const painted = paintCalls(paintPreview(theme, card, { muted: false, rider: false }));
  const fills = painted.filter((c) => c.name === 'fill').map((c) => c.fill);

  it('shows the slide as the rail with its buffer', () => {
    const rail = painted.filter((c) => c.name === 'stroke' && c.width === RAIL.core);
    expect(rail.map((c) => c.stroke)).toEqual([css(theme.slide)]);
    expect(fills).toContain(css(theme.rail?.buffer ?? 0));
  });

  it('shows its roof and finds, and no sun', () => {
    expect(fills).toContain(css(CAVE.crystal));
    expect(fills).toContain(css(mix(theme.ground, PALETTE.ink, 0.45)));
    expect(fills).not.toContain(css(theme.sun));
  });

  it('keeps the strip of finds whole above its bottom edge', () => {
    const top = card.height - LODE.heightDp;
    expect(painted.filter((c) => c.name === 'translate').map((c) => c.args)).toContainEqual([0, top]);
  });
});
