import { describe, expect, it, vi } from 'vitest';
import { themeOf, type Theme } from '../content/themes';
import themesJson from '../content/themes.json';
import { buildTrack, groundYOf, offsetRight, TRACK_START, type PieceKind, type TrackNode } from '../core';
import { drawButtons, drawCountPill, type TrackColours } from './drawHud';
import { paintPlane, paintSkyArch, paintTower, paintTrackBack, paintTrackFront, type Paint } from './paintBackdrop';
import { HORIZONS } from './paintScenery';
import { recordCalls } from './testFixtures';
import { PALETTE } from './theme';
import { faded } from './ui/face';
import { hudLayout } from './utils/layout';
import { archFrame, PLANES, type PlaneId } from './utils/planes';
import { TOWER, TOWER_OUTLINE_DP, TOWER_REF_SCALE, towerBox } from './utils/tower';
import { jointsOf, trackBox } from './utils/trackLayer';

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

interface Call {
  readonly name: string;
  readonly args: readonly number[];
  readonly fill: unknown;
  readonly stroke: unknown;
  readonly width: number;
  readonly cap: string;
  readonly alpha: number;
}

const calls = (paint: Paint): Call[] => {
  const out: Call[] = [];
  const state = { fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', globalAlpha: 1 };
  const ctx = new Proxy(state, {
    get:
      (_t, name: string) =>
      (...args: number[]): { addColorStop: () => void } => {
        const { fillStyle: fill, strokeStyle: stroke, lineWidth: width, lineCap: cap, globalAlpha: alpha } = state;
        out.push({ name, args, fill, stroke, width, cap, alpha });
        return { addColorStop: (): void => undefined };
      },
  });
  paint(ctx as unknown as CanvasRenderingContext2D);
  return out;
};

const only = (list: readonly Call[], name: string): Call[] => list.filter((c) => c.name === name);

const striped = themeOf('rainbow');
const plain = ['playground', 'park', 'winter'].map((id) => [id, themeOf(id)] as const);
const STRIPES = ['#e8322f', '#ff8a00', '#ffd500', '#2fbf4f', '#1f8fff', '#8b3fd6'];
const OPTIONAL = [
  'stripes',
  'trackWidth',
  'farWall',
  'joint',
  'narrowJoint',
  'rung',
  'deck',
  'handrail',
  'floor',
  'skyArch',
] as const;

const PIECES_LAID: readonly PieceKind[] = ['curve-down', 'bump', 'curve-down', 'straight', 'curve-up'];
const SCALE = 40;
const nodes = buildTrack({ ...TRACK_START, pieces: PIECES_LAID });
const joints = jointsOf(PIECES_LAID, nodes);
const box = trackBox(nodes, groundYOf(nodes), SCALE);
const front = (theme: Theme): Call[] => calls(paintTrackFront(theme, nodes, joints, box, SCALE));
const back = (theme: Theme): Call[] => calls(paintTrackBack(theme, nodes, undefined, box, SCALE));

/** dp below the ride line, at the first node, of each stroke of a wall. */
const drops = (list: readonly Call[], shift = 0): number[] => {
  const [start] = nodes as [TrackNode];
  const rideY = (box.top - start.y) * SCALE + shift;
  const first = only(list, 'moveTo').slice(0, only(list, 'stroke').length - joints.length * 2);
  return first.map((c) => ((c.args[1] ?? 0) - rideY) / Math.cos(start.heading));
};

const plane = (theme: Theme, id: PlaneId): Call[] =>
  PLANES.filter((spec) => spec.id === id).flatMap((spec) => calls(paintPlane(theme, spec)));
const specOf = (id: PlaneId): (typeof PLANES)[number] => {
  const spec = PLANES.find((p) => p.id === id);
  if (!spec) throw new Error(`no plane ${id}`);
  return spec;
};

describe.each(plain)('a theme without the optional look fields (%s)', (id, theme) => {
  it('carries none of them', () => {
    expect(Object.keys(theme).filter((key) => (OPTIONAL as readonly string[]).includes(key))).toEqual([]);
  });

  it('has an 8 dp track with a sheen, hung under the ride line, and 3 dp clamps in the sheen colour', () => {
    const strokes = only(front(theme), 'stroke');
    expect(strokes.map((c) => c.width)).toEqual([12, 8, 2, ...joints.flatMap(() => [7, 3])]);
    const [, wall, sheen] = strokes;
    expect(wall?.stroke).toBe((themesJson as Record<string, { slide: string }>)[id]?.slide);
    expect(strokes.at(-1)?.stroke).toBe(sheen?.stroke);
    expect(new Set(strokes.map((c) => c.cap))).toEqual(new Set(['round']));
    expect(drops(front(theme)).map((d) => Math.round(d * 100) / 100)).toEqual([4, 4, expect.any(Number)]);
  });

  it('builds its tower in star yellow and wood, with no curve on it', () => {
    const tower = calls(paintTower(theme, towerBox(8)));
    const colours = tower.flatMap((c) => [c.fill, c.stroke]);
    expect(colours).toContain('#ffc21a');
    expect(colours).toContain('#c98f5a');
    expect(only(tower, 'arc')).toEqual([]);
  });

  it('has a band of ground above the horizon and a plain one below it', () => {
    const { periodDp, heightDp, aboveDp } = specOf('stage');
    expect(only(plane(theme, 'stage'), 'arc')).toEqual([]);
    expect(only(plane(theme, 'stage'), 'fillRect').map((c) => c.args)).toEqual([
      [0, 0, periodDp, aboveDp],
      [0, aboveDp, periodDp, heightDp - aboveDp],
      [0, aboveDp - 1.5, periodDp, 3],
    ]);
  });

  it('draws its piece buttons as three plain lines with no connectors', () => {
    const drawn = buttonCalls(theme);
    expect(drawn.filter(([name]) => name === 'fillCircle')).toEqual([]);
    expect(drawn.filter(([name, width]) => name === 'lineStyle' && width === 7.5)).toHaveLength(1);
  });
});

describe.each([
  ['playground', '#af5e2b', '#ffc398'],
  ['park', '#2861ac', '#a1c5f1'],
  ['winter', '#9b3438', '#f1a6a1'],
])('the plain track of %s', (id, farWall, sheen) => {
  it('has its own darker shade on the far wall', () => {
    expect(only(back(themeOf(id)), 'stroke')[1]?.stroke).toBe(farWall);
  });

  it('has a light sheen 2 dp above the middle of the near wall', () => {
    const painted = front(themeOf(id));
    expect(only(painted, 'stroke')[2]?.stroke).toBe(sheen);
    const [, wall, shine] = only(painted, 'moveTo').map((c) => c.args);
    expect(shine).toEqual([wall?.[0], (wall?.[1] ?? 0) - 2]);
  });
});

const PIECE_BUTTON = { id: 'curve-down', x: 0, y: 0, width: 64, height: 64 } as const;
const buttonCalls = (track: TrackColours, dimmed = false): unknown[][] =>
  recordCalls((gfx) => {
    drawButtons(gfx, [PIECE_BUTTON], { isDimmed: () => dimmed, pressed: undefined, track });
  });

describe('a striped track', () => {
  const strokes = only(front(striped), 'stroke');
  const bands = strokes.slice(1, 7);

  it('paints the stripes from the top down inside the ink outline, without a sheen', () => {
    expect(strokes).toHaveLength(7 + joints.length * 2);
    expect([strokes[0]?.width, strokes[0]?.stroke]).toEqual([16, '#1b2a4a']);
    expect(bands.map((c) => c.stroke)).toEqual(STRIPES);
    for (const band of bands) expect(band.width).toBeCloseTo(12 / 6 + 0.35);
    expect(
      drops(front(striped))
        .slice(1)
        .map((d) => Math.round(d)),
    ).toEqual([1, 3, 5, 7, 9, 11]);
  });

  it('ends the stripes square and everything else round', () => {
    expect(bands.map((c) => c.cap)).toEqual(Array(6).fill('butt'));
    expect([strokes[0], ...strokes.slice(7)].map((c) => c?.cap)).toEqual(Array(1 + joints.length * 2).fill('round'));
  });

  it('grows down from the ride line, so the top edge of the wall stays where the rider sits', () => {
    const [outline] = drops(front(striped));
    expect((outline ?? 0) - 12 / 2).toBeCloseTo(0);
  });

  it('has 3 dp clamps in the joint colour that reach across the whole wall', () => {
    const [ink, clamp] = strokes.slice(7);
    expect([ink?.width, clamp?.width, clamp?.stroke]).toEqual([7, 3, '#2f8fe8']);
    const [from, to] = [only(front(striped), 'moveTo').at(-1)?.args, only(front(striped), 'lineTo').at(-1)?.args];
    expect(Math.hypot((to?.[0] ?? 0) - (from?.[0] ?? 0), (to?.[1] ?? 0) - (from?.[1] ?? 0))).toBeCloseTo(12 + 2 * 1.5);
  });

  it('keeps the far wall 8 dp wide, in its own colour', () => {
    const walls = only(back(striped), 'stroke');
    expect(walls.map((c) => c.width)).toEqual([12, 8]);
    expect(walls[1]?.stroke).toBe('#2662a1');
    const path = (theme: Theme): unknown[] => back(theme).map(({ name, args, width }) => [name, args, width]);
    expect(path(striped)).toEqual(path(themeOf('playground')));
  });

  it('is 8 dp wide when a theme names no width', () => {
    const narrow: Theme = { ...themeOf('playground'), stripes: striped.stripes ?? [] };
    expect(only(front(narrow), 'stroke')[0]?.width).toBe(12);
  });

  it('stays inside the track image, clamps and outline included', () => {
    for (const c of front(striped).filter((call) => call.name === 'moveTo' || call.name === 'lineTo')) {
      const [x = 0, y = 0] = c.args;
      const reach = 16 / 2;
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(reach);
      expect(x).toBeLessThanOrEqual(box.width - reach);
      expect(y).toBeLessThanOrEqual(box.height - reach);
    }
  });

  it('is offset to the right of the ride line, half a stripe more for each colour', () => {
    const [, second] = offsetRight(nodes, 3 / SCALE);
    const moved = only(front(striped), 'lineTo')[nodes.length - 1 + nodes.length - 1];
    expect(moved?.args[0]).toBeCloseTo(((second?.x ?? 0) - box.left) * SCALE);
  });
});

describe('the tower of a theme with its own colours and handrails', () => {
  const tall = towerBox(8);
  const painted = calls(paintTower(striped, tall));
  const bare: Theme = themeOf('playground');

  it('paints the rungs and the deck in them', () => {
    const colours = painted.flatMap((c) => [c.fill, c.stroke]);
    expect(colours).toContain('#bfe4ff');
    expect(colours).toContain('#ffffff');
    expect(colours).not.toContain('#ffc21a');
    expect(colours).not.toContain('#c98f5a');
  });

  it('has a loop over each rail of the ladder, only when the theme names one', () => {
    expect(only(painted, 'arc')).toHaveLength(4);
    expect(only(calls(paintTower(bare, tall)), 'arc')).toEqual([]);
  });

  it('keeps the outlined loops inside the box every tower has', () => {
    const half = (TOWER.postWidth * TOWER_REF_SCALE) / 2 + TOWER_OUTLINE_DP;
    for (const { args } of only(painted, 'arc')) {
      const [x = 0, y = 0, radius = 0] = args;
      expect(y - radius - half).toBeGreaterThanOrEqual(0);
      expect(x - radius - half).toBeGreaterThanOrEqual(0);
      expect(x + radius + half).toBeLessThanOrEqual(tall.width * TOWER_REF_SCALE);
    }
  });
});

describe('a cloud floor', () => {
  const { periodDp: width, aboveDp: horizon, heightDp } = specOf('stage');
  const floor = plane(striped, 'stage');
  const puffs = only(floor, 'arc').map((c) => c.args);

  it('leaves the sky above the horizon and keeps the ground line where it was', () => {
    expect(only(floor, 'fillRect').map((c) => c.args)).toEqual([
      [0, horizon, width, heightDp - horizon],
      [0, horizon - 1.5, width, 3],
    ]);
  });

  it('has puffs under the line only, clear of the plain ground drawn over the foot of the tile', () => {
    const covered = specOf('stage').heightDp - 4;
    for (const [, y = 0, r = 0] of puffs) {
      expect(y - r).toBeGreaterThan(horizon + 1.5);
      expect(y + r).toBeLessThanOrEqual(covered);
    }
  });

  it('wraps its puffs across the tile edges', () => {
    const drawn = new Set(puffs.map(([x, y, r]) => [x, y, r].join()));
    for (const [x = 0, y, r] of puffs.filter(([at = 0]) => at >= 0 && at < width)) {
      expect(drawn).toContain([x - width, y, r].join());
      expect(drawn).toContain([x + width, y, r].join());
    }
  });
});

describe.each([
  ['far bank of the horizon', 'farHills', plane(striped, 'farHills')],
  ['near bank of the horizon', 'nearHills', plane(striped, 'nearHills')],
  ['cloud bank instead of a fence', 'fence', plane(striped, 'fence')],
] as const)('the %s', (_name, id, painted) => {
  const { periodDp: width, heightDp: height } = specOf(id);
  const puffs = only(painted, 'arc').map((c) => c.args);

  it('is one seamless tile of puffs that stay under its top', () => {
    expect(puffs.length).toBeGreaterThan(0);
    const drawn = new Set(puffs.map(([x = 0, y, r]) => [x.toFixed(6), y, r].join()));
    for (const [x = 0, y = 0, r = 0] of puffs) {
      expect(y - r).toBeGreaterThanOrEqual(0);
      if (x >= 0 && x < width) {
        expect(drawn).toContain([(x - width).toFixed(6), y, r].join());
        expect(drawn).toContain([(x + width).toFixed(6), y, r].join());
      }
    }
    expect(only(painted, 'fillRect')[0]?.args).toEqual([0, expect.any(Number), width, expect.any(Number)]);
    expect((only(painted, 'fillRect')[0]?.args[1] ?? 0) + (only(painted, 'fillRect')[0]?.args[3] ?? 0)).toBe(height);
    expect(only(painted, 'stroke')).toEqual([]);
  });
});

describe('the cloud horizon', () => {
  it('is paler far off than near by, and throws no reflection', () => {
    expect(only(plane(striped, 'farHills'), 'fill')[0]?.fill).not.toBe(
      only(plane(striped, 'nearHills'), 'fill')[0]?.fill,
    );
    expect(HORIZONS[striped.horizon].reflection).toBeUndefined();
  });
});

describe('the sky arch', () => {
  const arch = striped.skyArch;
  if (!arch) throw new Error('no arch');
  const frame = archFrame(arch, STRIPES.length);
  const painted = calls(paintSkyArch(striped));

  it('draws one faint arc for each stripe colour, the outermost first', () => {
    const strokes = only(painted, 'stroke');
    expect(strokes.map((c) => c.stroke)).toEqual(STRIPES);
    expect(new Set(strokes.map((c) => c.alpha))).toEqual(new Set([0.28]));
    expect(
      only(painted, 'arc')
        .slice(0, 6)
        .map((c) => c.args[2]),
    ).toEqual([112, 105, 98, 91, 84, 77]);
  });

  it('covers both ends with solid clouds, and keeps all of it inside its frame', () => {
    const bows = only(painted, 'arc').slice(0, 6);
    const clouds = only(painted, 'arc').slice(6);
    expect(new Set(clouds.map((c) => c.alpha))).toEqual(new Set([1]));
    for (const { args } of bows) {
      const [x = 0, y = 0, r = 0, from = 0, to = 0] = args;
      for (const a of [from, to]) {
        const end = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
        expect(
          clouds.some((c) => Math.hypot(end.x - (c.args[0] ?? 0), end.y - (c.args[1] ?? 0)) <= (c.args[2] ?? 0)),
        ).toBe(true);
      }
    }
    for (const { args } of clouds) {
      const [x = 0, y = 0, r = 0] = args;
      expect(x - r).toBeGreaterThanOrEqual(0);
      expect(x + r).toBeLessThanOrEqual(frame.width);
      expect(y - r).toBeGreaterThanOrEqual(0);
      expect(y + r).toBeLessThanOrEqual(frame.height);
    }
  });

  it('paints nothing for a theme without one', () => {
    expect(calls(paintSkyArch(themeOf('playground')))).toEqual([]);
  });
});

describe('striped piece icons', () => {
  const widths = (drawn: readonly unknown[][]): unknown[] =>
    drawn.filter(([name]) => name === 'lineStyle').map((c) => c[1]);
  const radii = (drawn: readonly unknown[][]): unknown[] =>
    drawn.filter(([name]) => name === 'fillCircle').map((c) => c[3]);
  const colours = (drawn: readonly unknown[][]): unknown[] =>
    drawn.flatMap(([name, ...args]) => (name === 'lineStyle' ? [args[1]] : name === 'fillStyle' ? [args[0]] : []));
  const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
  const pill = recordCalls((gfx) => {
    drawCountPill(gfx, hudLayout({ width: 640, height: 360 }, NONE), false, striped);
  });

  it('are 10 wide on a button, with a connector of radius 5 at each end', () => {
    const drawn = buttonCalls(striped);
    expect(widths(drawn).slice(-9)).toEqual([14, ...Array<number>(6).fill(10 / 6 + 0.3), 2, 2]);
    // the ink round the end of the piece, then the connector on it
    expect(radii(drawn).slice(-4)).toEqual([7, 7, 5, 5]);
    expect(colours(drawn)).toEqual(expect.arrayContaining([0xe8322f, 0x8b3fd6, 0x2f8fe8]));
  });

  it('run from red on top to violet underneath', () => {
    const drawn = buttonCalls(striped);
    const heights = (colour: number): number[] => {
      const style = drawn.findIndex(([name, , used]) => name === 'lineStyle' && used === colour);
      const [, points] = drawn[style + 1] as [string, readonly { y: number }[]];
      return points.map((p) => p.y);
    };
    const violet = heights(0x8b3fd6);
    for (const [i, red] of heights(0xe8322f).entries()) expect(red).toBeLessThan(violet[i] ?? 0);
  });

  it('are 8 wide in the piece counter, with a connector of radius 3.6', () => {
    expect(widths(pill)).toContain(12);
    expect(radii(pill).slice(-4)).toEqual([6, 6, 3.6, 3.6]);
  });

  it('fade every colour of a disabled piece into the bar', () => {
    const drawn = colours(buttonCalls(striped, true));
    for (const colour of [...(striped.stripes ?? []), PALETTE.ink, 0x2f8fe8]) {
      expect(drawn).toContain(faded(colour));
      expect(drawn).not.toContain(colour);
    }
  });
});

describe('clamps seen from far out', () => {
  const length = nodes.at(-1)?.distance ?? 0;
  // the scale at which the 3 dp clamps and their outlines cover exactly a quarter of the track
  const quarter = (joints.length * 7 * 4) / length;
  const widths = (theme: Theme, scale: number): number[] =>
    only(calls(paintTrackFront(theme, nodes, joints, trackBox(nodes, groundYOf(nodes), scale), scale)), 'stroke')
      .slice(-joints.length * 2)
      .map((c) => c.width);
  const pairs = (ink: number, core: number): number[] => joints.flatMap(() => [ink, core]);

  it('stay 3 dp while they cover a quarter of the track or less', () => {
    expect(widths(striped, quarter * 3)).toEqual(pairs(7, 3));
    expect(widths(striped, quarter * 1.001)).toEqual(pairs(7, 3));
  });

  it('narrow to 2 dp once they would cover more than a quarter', () => {
    expect(widths(striped, quarter * 0.999)).toEqual(pairs(6, 2));
    expect(widths(striped, quarter / 3)).toEqual(pairs(6, 2));
  });

  it.each(plain)('never narrow in a theme that names no narrow width (%s)', (_id, theme) => {
    for (const scale of [quarter * 3, quarter * 0.999, quarter / 10]) expect(widths(theme, scale)).toEqual(pairs(7, 3));
  });
});
