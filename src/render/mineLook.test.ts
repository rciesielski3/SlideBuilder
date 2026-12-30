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
  paintGlow,
  paintLode,
  paintPlane,
  paintProps,
  paintTower,
  paintTrackBack,
  paintTrackFront,
} from './paintBackdrop';
import { paintPreview } from './paintPreview';
import { RIDER_DEPTH } from './rider';
import { contrast, luminance, paintCalls, recordCalls, testSession, type PaintCall } from './testFixtures';
import { CAVE, css, PALETTE, UI } from './theme';
import { faded } from './ui/face';
import { greyscale, mix } from './utils/colour';
import { glowFrame, glowStrength } from './utils/glow';
import { hudLayout, worldInsets, type Rect } from './utils/layout';
import { CEILING, LODE, PLANES, type PlaneId } from './utils/planes';
import { prepareRide } from './utils/prepareRide';
import { RAIL, SLEEPER_GAP, sleeperDistance, sleepersOf, type Sleeper } from './utils/rail';
import { FLAG_HEIGHT_M, FLAG_OFFSET_M, FLAG_WIDTH_M, sandboxSpan, supportOf } from './utils/stageProps';
import { towerBox, TOWER_REF_SCALE } from './utils/tower';
import { trackBox } from './utils/trackLayer';
import {
  buildView,
  easeIntoPlayback,
  INTRO_S,
  MAX_BUILD_SCALE,
  playbackCamera,
  type ViewTransform,
} from './utils/view';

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
  // levelled out at once and then long: fitted by width, so the horizon stands highest on a short, wide screen
  ['curve-up', 'bump', 'bump', ...Array<PieceKind>(9).fill('straight')],
  ['curve-up', 'curve-up', 'bump', ...Array<PieceKind>(9).fill('straight')],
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
const BRIGHT = Object.values(CAVE).map(css);

const roof = (): PaintCall[] => paintCalls(paintCeiling(theme, CEILING.periodDp, CEILING.heightDp));
const lode = (): PaintCall[] => paintCalls(paintLode(theme, LODE.periodDp));
const findColours = new Set(
  lode()
    .filter((c) => c.name === 'fill')
    .map((c) => String(c.fill)),
);

/** Top and bottom of what one call of a painter adds to a shape. */
const reach = ({ name, args }: PaintCall): number[] => {
  const [, y = 0] = args;
  if (name === 'moveTo' || name === 'lineTo') return [y];
  if (name === 'arc') return [y - (args[2] ?? 0), y + (args[2] ?? 0)];
  if (name === 'ellipse') return [y - (args[3] ?? 0), y + (args[3] ?? 0)];
  return [];
};

/** A curve stays between its ends and its control point. */
const curveReach = ({ name, args }: PaintCall): number[] =>
  name === 'quadraticCurveTo' ? [args[1] ?? 0, args[3] ?? 0] : [];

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
    expect(findColours.size).toBe(4);
    expect(LODE.dropDp).toBeGreaterThan(0);
    for (const y of lode().flatMap(reach)) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(LODE.heightDp);
    }
  });

  it('has nothing bright above the horizon, on the roof or in the sky, and none of the finds', () => {
    const above = [...PLANES.flatMap(({ id }) => plane(id).painted), ...roof()].map((c) => String(c.fill));
    for (const colour of [...BRIGHT, ...findColours]) expect(above).not.toContain(colour);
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
    expect(paintCalls(paintLode(open, LODE.periodDp))).toEqual([]);
  });
});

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
const CASES = SCREENS.flatMap((screen) => INSETS.map((insets) => [screen, insets] as const));
const RIDDEN: readonly (readonly PieceKind[])[] = [[], ...TRACKS];
const RUNS = RIDDEN.map((pieces) =>
  pieces.length > 0 ? prepareRide({ pieces: [...pieces] }, testSession().context) : undefined,
);

interface Shot {
  readonly screen: 'build' | 'playing';
  readonly view: ViewTransform;
  readonly nodes: readonly TrackNode[];
}

/** Every frame of a level: building, easing into the ride and riding, for each track. */
const shotsOf = (screen: (typeof SCREENS)[number], safeArea: (typeof INSETS)[number]): Shot[] => {
  const layout = hudLayout(screen, safeArea);
  return RIDDEN.flatMap((pieces, i) => {
    const nodes = nodesOf(pieces);
    const built = buildView(nodes, screen, worldInsets('build', layout, 24), layout.topBar.height);
    const shots: Shot[] = [{ screen: 'build', view: built, nodes }];
    const run = RUNS[i];
    const [start] = nodes;
    if (!run || !start) return shots;
    const camera = playbackCamera();
    for (const [at, { x, y }] of run.ride.samples.filter((_, j) => j % 20 === 0).entries()) {
      const view = camera(run, screen, worldInsets('playing', layout, 24), { x, y });
      shots.push({ screen: 'playing', view, nodes: run.nodes });
      if (at === 0) {
        for (const share of [0.25, 0.5, 0.75]) {
          shots.push({
            screen: 'playing',
            view: easeIntoPlayback(built, view, start, share * INTRO_S),
            nodes: run.nodes,
          });
        }
      }
    }
    return shots;
  });
};

const STARTS = [-10, -20, -25].map((startHeadingDeg) => ({ ...TRACK_START, startHeadingDeg, startSpeed: 0.5 }));

/** The build screen of every track from each start a level of this world may have. */
const draftsOf = (screen: (typeof SCREENS)[number], safeArea: (typeof INSETS)[number]): Shot[] => {
  const layout = hudLayout(screen, safeArea);
  return STARTS.flatMap((start) =>
    TRACKS.map((pieces): Shot => {
      const nodes = buildTrack({ ...start, pieces });
      const view = buildView(nodes, screen, worldInsets('build', layout, 24), layout.topBar.height);
      return { screen: 'build', view, nodes };
    }),
  );
};

const horizonOf = ({ view, nodes }: Shot): number => view.toScreen({ x: 0, y: groundYOf(nodes) }).y;

/** The strongest the glow of a frame gets anywhere in a rectangle of the screen. */
const glowOn = ({ view, nodes }: Shot, screen: (typeof SCREENS)[number], { x, y, width, height }: Rect): number => {
  const glow = glowFrame(nodes, view, screen);
  // the point of the rectangle nearest to the middle of the glow
  const nearX = Math.min(Math.max(glow.x, x), x + width);
  const nearY = Math.min(Math.max(glow.y, y), y + height);
  return (theme.glow ?? 0) * glowStrength(Math.hypot((nearX - glow.x) / glow.rx, (nearY - glow.y) / glow.ry));
};

/** The finds of one tile: the drawn points, split where bare rock lies between them. */
const finds = (): { x: number; y: number; width: number; height: number }[] => {
  const points = lode()
    .flatMap(({ name, args }) => {
      const [x = 0, y = 0, r = 0] = args;
      if (name === 'moveTo' || name === 'lineTo') return [{ x, y }];
      if (name !== 'arc') return [];
      return [
        { x: x - r, y: y - r },
        { x: x + r, y: y + r },
      ];
    })
    .sort((a, b) => a.x - b.x);
  const groups: (typeof points)[] = [];
  for (const point of points) {
    const group = groups.at(-1);
    if (group && point.x - (group.at(-1)?.x ?? 0) < 20) group.push(point);
    else groups.push([point]);
  }
  return groups.map((group) => {
    const xs = group.map((p) => p.x);
    const ys = group.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  });
};

describe('the finds in the ground', () => {
  it('leave nothing lying among the boulders behind the track', () => {
    const boulders = plane('fence').painted;
    expect(boulders.filter((c) => c.name === 'fill')).toHaveLength(1);
    expect(boulders.filter((c) => c.name === 'arc' || c.name === 'ellipse')).toEqual([]);
  });

  it('are tints of the ground without a halo, so that they read as rock', () => {
    for (const colour of findColours) {
      expect(contrast(colour, theme.ground)).toBeGreaterThan(1.15);
      expect(contrast(colour, theme.ground)).toBeLessThan(2.5);
    }
    expect(lode().filter((c) => c.name === 'ellipse')).toEqual([]);
    for (const { alpha } of lode()) expect(alpha).toBe(1);
  });

  it('are small, few, and lie at uneven spots and depths', () => {
    const found = finds();
    expect(found).toHaveLength(4);
    // at most one in 150 dp
    expect(LODE.periodDp / found.length).toBeGreaterThan(150);
    for (const { width, height } of found) {
      expect(width).toBeLessThan(24);
      expect(height).toBeLessThan(17);
    }
    const xs = found.map((f) => f.x);
    const gaps = xs.map((x, i) => (xs[i + 1] ?? (xs[0] ?? 0) + LODE.periodDp) - x);
    for (const [i, gap] of gaps.entries()) {
      for (const other of gaps.slice(i + 1)) expect(Math.abs(gap - other)).toBeGreaterThan(20);
    }
    const depths = found.map((f) => f.y);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(4);
  });

  it.each(CASES)('are never cut by the piece bar, on %j with insets %j', (screen, safeArea) => {
    const layout = hudLayout(screen, safeArea);
    const deepest = LODE.dropDp + Math.max(...lode().flatMap(reach));
    for (const shot of [...shotsOf(screen, safeArea), ...draftsOf(screen, safeArea)]) {
      if (shot.screen === 'build') expect(horizonOf(shot) + deepest).toBeLessThanOrEqual(layout.bottomBar.y);
    }
  });
});

describe('the top row over the cave', () => {
  it.each(CASES)('never has a bright thing under its goals or buttons, on %j with insets %j', (screen, safeArea) => {
    const layout = hudLayout(screen, safeArea);
    const rows = [layout.back, layout.goals, layout.rideGoals, layout.count];
    const rowBottom = Math.max(...rows.map((r) => r.y + r.height));
    // the finds start under the horizon, so it is enough that the horizon stays under the top row
    for (const shot of shotsOf(screen, safeArea)) expect(horizonOf(shot)).toBeGreaterThanOrEqual(rowBottom);
  });

  it.each(CASES)('stays dark under its goals and buttons with the glow, on %j with insets %j', (screen, safeArea) => {
    const layout = hudLayout(screen, safeArea);
    const rects = [layout.back, layout.goals, layout.rideGoals, layout.count, layout.skip, ...layout.barButtons];
    const strongest = Math.max(
      ...shotsOf(screen, safeArea).flatMap((shot) => rects.map((rect) => glowOn(shot, screen, rect))),
    );
    // everything painted under the glow
    const under = [css(theme.sky), ...(['farHills', 'nearHills'] as const).flatMap(fillsOf).map((f) => f.colour)];
    for (const colour of under) {
      expect(luminance(css(mix(Number.parseInt(colour.slice(1), 16), theme.sun, strongest)))).toBeLessThan(0.3);
    }
  });
});

describe('the crystals on the back wall', () => {
  const wall = css(mix(theme.hills, theme.ground, 0.6));
  const far = plane('nearHills').painted;
  const fills = fillsOf('nearHills').filter((f) => f.colour !== wall);
  const low = Math.min(...fills.map((f) => f.low));
  const high = Math.max(...fills.map((f) => f.high));

  const colours = [...new Set(fills.map((f) => f.colour))];

  it('are a few dim clusters of a lit and a shaded side, without an outline', () => {
    // three shards to a cluster, two fills to a shard
    expect(fills.length).toBeGreaterThanOrEqual(3 * 6);
    expect(fills.length).toBeLessThanOrEqual(6 * 6);
    expect(colours).toHaveLength(2);
    expect(far.filter((c) => c.name === 'stroke')).toEqual([]);
    for (const { alpha } of far) expect(alpha).toBe(1);
  });

  it('are close to the wall in lightness, and far darker than the flag', () => {
    for (const colour of colours) {
      expect(contrast(colour, wall)).toBeGreaterThan(1.05);
      expect(contrast(colour, wall)).toBeLessThan(1.5);
      expect(contrast(css(PALETTE.go), colour)).toBeGreaterThanOrEqual(3);
      expect(contrast(css(theme.slide), colour)).toBeGreaterThanOrEqual(3);
    }
  });

  it('do not cross the seam of their tile', () => {
    const { spec } = plane('nearHills');
    const xs = far.filter((c) => c.name === 'lineTo' && c.fill !== wall).map((c) => c.args[0] ?? 0);
    expect(Math.min(...xs)).toBeGreaterThan(0);
    expect(Math.max(...xs)).toBeLessThan(spec.periodDp);
  });

  it.each(CASES)('never reach a goal pill or a button, on %j with insets %j', (screen, safeArea) => {
    const layout = hudLayout(screen, safeArea);
    // the pills scroll nothing but the crystals do, so only the height can keep them apart
    const top = [layout.back, layout.goals, layout.rideGoals, layout.count].map((r) => r.y + r.height + UI.lip);
    for (const shot of [...shotsOf(screen, safeArea), ...draftsOf(screen, safeArea)]) {
      const horizon = horizonOf(shot);
      expect(horizon - high).toBeGreaterThanOrEqual(Math.max(...top));
      const buttons = shot.screen === 'build' ? layout.barButtons : [];
      for (const button of buttons) expect(horizon - low).toBeLessThanOrEqual(button.y);
    }
  });
});

describe('the glow behind the track', () => {
  const painted = (): { stops: [number, string][]; fills: number[][] } => {
    const stops: [number, string][] = [];
    const fills: number[][] = [];
    const ctx = {
      createRadialGradient: (): object => ({
        addColorStop: (at: number, colour: string): void => void stops.push([at, colour]),
      }),
      fillRect: (...args: number[]): void => void fills.push(args),
    };
    paintGlow(theme.sun, theme.glow ?? 0, 256)(ctx as unknown as CanvasRenderingContext2D);
    return { stops, fills };
  };

  // a canvas gradient runs straight from stop to stop, so too few stops turn the soft fade into a cone with a rim
  it('follows its fade between the stops too', () => {
    const stops = painted().stops.map(([at, colour]) => [at, Number.parseInt(colour.slice(7), 16) / 255] as const);
    for (let i = 0; i <= 100; i += 1) {
      const r = i / 100;
      const next = Math.max(
        1,
        stops.findIndex(([at]) => at >= r),
      );
      const [from = 0, low = 0] = stops[next - 1] ?? [];
      const [to = 1, high = 0] = stops[next] ?? [];
      const alpha = low + ((high - low) * (r - from)) / (to - from);
      expect(Math.abs(alpha - (theme.glow ?? 0) * glowStrength(r))).toBeLessThan(0.01);
    }
  });

  it('leaves the rail standing out even at its brightest', () => {
    for (const colour of [theme.sky, theme.hills]) {
      expect(contrast(css(theme.slide), css(mix(colour, theme.sun, theme.glow ?? 0)))).toBeGreaterThanOrEqual(3);
    }
  });

  it('is warm, fades from its peak to nothing and fills its texture once', () => {
    const { stops, fills } = painted();
    expect(fills).toEqual([[0, 0, 256, 256]]);
    const alphas = stops.map(([, colour]) => Number.parseInt(colour.slice(7), 16) / 255);
    for (const [at, colour] of stops) {
      expect(colour.slice(0, 7)).toBe(css(theme.sun));
      expect(Number.parseInt(colour.slice(7), 16)).toBe(Math.round((theme.glow ?? 0) * glowStrength(at) * 255));
    }
    expect(stops.at(0)?.[0]).toBe(0);
    expect(stops.at(-1)?.[0]).toBe(1);
    expect(alphas.at(0)).toBeCloseTo(theme.glow ?? Number.NaN, 2);
    expect(alphas.at(-1)).toBe(0);
  });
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

  const flagBox = ({ view, nodes }: Shot): Rect => {
    const pole = sandboxSpan(nodes).right + FLAG_OFFSET_M;
    const ground = groundYOf(nodes);
    // the pole is 4 dp wide at the scale its picture is painted at
    const left = view.toScreen({ x: pole, y: 0 }).x - (2 * view.scale) / TOWER_REF_SCALE;
    const top = view.toScreen({ x: 0, y: ground + FLAG_HEIGHT_M }).y;
    return {
      x: left,
      y: top,
      width: view.toScreen({ x: pole + FLAG_WIDTH_M, y: 0 }).x - left,
      height: view.toScreen({ x: 0, y: ground }).y - top,
    };
  };

  // the roof and its light rim are not among the colours behind the flag, because it never reaches up to them
  it.each(CASES)('stands clear below the roof, on %j with insets %j', (screen, safeArea) => {
    const painted = roof();
    const rim = Math.max(...painted.filter((c) => c.name === 'stroke').map((c) => c.width));
    const roofBottom = Math.max(...painted.flatMap(reach), ...painted.flatMap(curveReach)) + rim / 2 - CEILING.tuckDp;
    for (const shot of shotsOf(screen, safeArea)) expect(flagBox(shot).y).toBeGreaterThan(roofBottom);
  });

  it.each(CASES)('keeps that contrast with the glow over it, on %j with insets %j', (screen, safeArea) => {
    const strongest = Math.max(...shotsOf(screen, safeArea).map((shot) => glowOn(shot, screen, flagBox(shot))));
    for (const colour of behind) {
      const lit = css(mix(Number.parseInt(colour.slice(1), 16), theme.sun, strongest));
      expect(contrast(flag, lit)).toBeGreaterThanOrEqual(3);
      expect(luma(flag) - luma(lit)).toBeGreaterThan(45);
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
    for (const colour of findColours) expect(fills).toContain(colour);
    expect(fills).toContain(css(mix(theme.ground, PALETTE.ink, 0.45)));
    expect(fills).not.toContain(css(theme.sun));
  });

  it('keeps the strip of finds whole above its bottom edge', () => {
    const top = card.height - LODE.heightDp;
    expect(painted.filter((c) => c.name === 'translate').map((c) => c.args)).toContainEqual([0, top]);
  });
});
