import { describe, expect, it } from 'vitest';
import { themeOf, type Theme } from '../content/themes';
import themesJson from '../content/themes.json';
import { WORLDS } from '../content/worlds';
import { paintPlane, paintProps, paintSun, paintTower, paintTrackFront } from './paintBackdrop';
import { BARRIERS, HORIZONS, paintFence, paintReflection, PROPS, TREES } from './paintScenery';
import { PLANES, sunCentre, type PlaneId } from './utils/planes';
import { towerBox } from './utils/tower';

type Call = readonly [string, ...number[]];

const record = (paint: (ctx: CanvasRenderingContext2D) => void): Call[] => {
  const calls: Call[] = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_t, name: string) =>
        (...args: number[]): { addColorStop: () => void } => {
          calls.push([name, ...args]);
          return { addColorStop: (): void => undefined };
        },
      set: (): boolean => true,
    },
  ) as CanvasRenderingContext2D;
  paint(ctx);
  return calls;
};

// the leftmost and rightmost point, and the highest and lowest one, of everything a painter draws
const extent = (calls: readonly Call[]): { left: number; right: number; top: number; bottom: number } => {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x = 0, y = 0, rx = 0, ry = rx): void => {
    xs.push(x - rx, x + rx);
    ys.push(y - ry, y + ry);
  };
  for (const [name, a, b, c, d] of calls) {
    if (name === 'arc') add(a, b, c);
    else if (name === 'ellipse') add(a, b, c, d);
    else if (name === 'moveTo' || name === 'lineTo') add(a, b);
    else if (name === 'fillRect') {
      add(a, b);
      add((a ?? 0) + (c ?? 0), (b ?? 0) + (d ?? 0));
    }
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

const plane = (id: PlaneId): { width: number; height: number } => {
  const spec = PLANES.find((p) => p.id === id);
  return { width: spec?.periodDp ?? 0, height: spec?.heightDp ?? 0 };
};

const lake = WORLDS.map((w) => themeOf(w.theme)).find((t) => HORIZONS[t.horizon].reflection) ?? themeOf('nope');

describe('trees and props', () => {
  const { width, height } = plane('fence');

  it.each(Object.keys(themesJson))('are not clipped by the tile of theme %s', (id) => {
    const theme = themeOf(id);
    const bare = { ...theme, barrier: 'picket' as const };
    const { left, right, top } = extent(record(paintFence(bare, width, height)));
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(width);
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it('keep a lamp well under 80 dp above the horizon', () => {
    const { top } = extent(
      record((ctx) => {
        PROPS.lamp.paint(ctx, lake, 50, height);
      }),
    );
    expect(height - top).toBeLessThan(80);
  });
});

describe('barrier', () => {
  const { width, height } = plane('fence');

  it('joins up across tiles: a hedge has the two halves of one bump on the tile edges', () => {
    const bumps = record((ctx) => {
      BARRIERS.hedge(ctx, lake, width, height);
    }).filter(([name]) => name === 'arc');
    const xs = bumps.map(([, x]) => x);
    const steps = new Set(xs.slice(1).map((x, i) => (x ?? 0) - (xs[i] ?? 0)));
    expect([xs[0], xs.at(-1), steps.size]).toEqual([0, width, 1]);
  });

  it('reaches well above the strip of ground that covers its foot', () => {
    const { top } = extent(
      record((ctx) => {
        BARRIERS.hedge(ctx, lake, width, height);
      }),
    );
    expect(height - top).toBeGreaterThanOrEqual(30);
  });
});

describe('lake horizon', () => {
  it('joins up across tiles and stays inside the far plane', () => {
    const { width, height } = plane('farHills');
    const calls = record(HORIZONS[lake.horizon].far(lake, width, height));
    const crowns = calls.filter(([name]) => name === 'quadraticCurveTo');
    const [, , startY] = calls.find(([name]) => name === 'moveTo') ?? ['moveTo'];
    expect(crowns.at(-1)?.slice(3)).toEqual([width, startY]);
    expect(Math.min(...crowns.map(([, , controlY]) => controlY ?? 0))).toBeGreaterThanOrEqual(0);
  });

  it('has water across the whole tile behind the reflection, wherever the camera is', () => {
    const { width, height } = plane('nearHills');
    const { reflection } = HORIZONS[lake.horizon];
    const centre = height - (reflection?.aboveDp ?? 0);
    const half = (reflection?.height ?? 0) / 2;
    const water = record(HORIZONS[lake.horizon].near(lake, width, height)).find(([name]) => name === 'fillRect');
    const [, x = 1, y = 0, w = 0, h = 0] = water ?? ['fillRect'];
    expect([x, w]).toEqual([0, width]);
    expect(y).toBeLessThanOrEqual(centre - half);
    expect(y + h).toBeGreaterThanOrEqual(centre + half);
  });
});

describe('round crown', () => {
  const highlight = (shine: number): number => {
    const spot = { kind: 'round', at: 0.5, scale: 1, foliage: 0x808080, shine } as const;
    const discs = record((ctx) => {
      TREES.round(ctx, lake, spot, 100, 100);
    }).filter(([name]) => name === 'arc');
    return discs.at(-1)?.[3] ?? 0;
  };

  it('has a smaller light patch when its shine is turned down', () => {
    expect(highlight(0.6)).toBeCloseTo(highlight(1) * 0.6);
  });
});

describe('theme data picks the scenery', () => {
  const drawn = (theme: Theme, id: PlaneId): Call[] =>
    PLANES.filter((spec) => spec.id === id).flatMap((spec) => record(paintPlane(theme, spec)));

  it.each<[string, Partial<Theme>, PlaneId]>([
    ['clouds', { clouds: 'puffy' }, 'clouds'],
    ['horizon', { horizon: 'hills' }, 'farHills'],
    ['horizon', { horizon: 'hills' }, 'nearHills'],
    ['barrier', { barrier: 'picket' }, 'fence'],
    ['trees', { trees: [] }, 'fence'],
  ])('redraws when a theme changes its %s', (_field, patch, id) => {
    expect(drawn({ ...lake, ...patch }, id)).not.toEqual(drawn(lake, id));
  });

  it('draws each listed prop on its side of the barrier, whatever the list order', () => {
    const { width, height } = plane('fence');
    const theme: Theme = {
      ...lake,
      trees: [],
      props: [
        { kind: 'bench', at: 0.8 },
        { kind: 'lamp', at: 0.4 },
      ],
    };
    expect(record(paintFence(theme, width, height))).toEqual(
      record((ctx) => {
        PROPS.lamp.paint(ctx, theme, 0.4 * width, height);
        BARRIERS[theme.barrier](ctx, theme, width, height);
        PROPS.bench.paint(ctx, theme, 0.8 * width, height);
      }),
    );
  });
});

describe('high clouds', () => {
  const spec = PLANES.find((p) => p.id === 'highClouds');
  if (!spec) throw new Error('highClouds missing');
  const { periodDp: width, heightDp: height } = spec;
  const themeWith = (clouds: Theme['clouds']): Theme => ({ ...lake, clouds });
  const shapeCalls = (clouds: Theme['clouds']): Call[] =>
    record(paintPlane(themeWith(clouds), spec)).filter(([name]) => name === 'arc' || name === 'ellipse');

  it('draw the cloud shapes of the theme: round puffs or flat ellipses', () => {
    expect(new Set(shapeCalls('puffy').map(([name]) => name))).toEqual(new Set(['arc']));
    expect(new Set(shapeCalls('flat').map(([name]) => name))).toEqual(new Set(['ellipse']));
  });

  const cloudy = Object.keys(themesJson).filter((id) => themeOf(id).clouds !== 'none');

  it('leave the sky of a theme without clouds empty, low and high', () => {
    for (const plane of PLANES.filter(({ id }) => id === 'clouds' || id === 'highClouds')) {
      expect(record(paintPlane(themeWith('none'), plane)).filter(([name]) => name !== 'fill')).toEqual([]);
    }
  });

  it.each(cloudy)('have a paint for theme %s that differs from the low clouds', (id) => {
    const theme = themeOf(id);
    const low = PLANES.find((p) => p.id === 'clouds');
    expect(record(paintPlane(theme, spec))).not.toEqual(low ? record(paintPlane(theme, low)) : []);
  });

  it.each<Theme['clouds']>(['puffy', 'flat'])(
    'wrap seamlessly: every %s cloud is repeated one tile either side',
    (kind) => {
      const calls = shapeCalls(kind);
      const key = ([, x = 0, y = 0, a = 0, b = 0]: Call): string => [x, y, a, b].map((n) => n.toFixed(6)).join();
      const drawn = new Set(calls.map(key));
      const middle = calls.filter(([, x = 0]) => x >= 0 && x < width);
      expect(middle.length).toBeGreaterThan(0);
      for (const [name, x = 0, ...rest] of middle) {
        expect(drawn).toContain(key([name, x - width, ...rest]));
        expect(drawn).toContain(key([name, x + width, ...rest]));
      }
    },
  );

  it.each<Theme['clouds']>(['puffy', 'flat'])('keep every %s cloud inside the tile vertically', (kind) => {
    const { top, bottom } = extent(shapeCalls(kind));
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(height);
  });
});

describe('scenery elements', () => {
  it.each(Object.keys(themesJson))('have no outline in theme %s', (id) => {
    const theme = themeOf(id);
    const { reflection } = HORIZONS[theme.horizon];
    const calls = PLANES.filter((spec) => spec.id !== 'stage').flatMap((spec) => record(paintPlane(theme, spec)));
    if (reflection) calls.push(...record(paintReflection(theme, reflection)));
    expect(calls.filter(([name]) => name.startsWith('stroke'))).toEqual([]);
  });
});

interface Ink {
  readonly name: string;
  readonly args: readonly number[];
  readonly style: unknown;
  readonly stroke: unknown;
}

// like `record`, but with the fill and stroke styles in force at each call
const inked = (paint: (ctx: CanvasRenderingContext2D) => void): Ink[] => {
  const calls: Ink[] = [];
  let style: unknown;
  let stroke: unknown;
  const ctx = new Proxy(
    {},
    {
      get:
        (_t, name: string) =>
        (...args: number[]): { addColorStop: () => void } => {
          calls.push({ name, args, style, stroke });
          return { addColorStop: (): void => undefined };
        },
      set: (_t, name, value): boolean => {
        if (name === 'fillStyle') style = value;
        if (name === 'strokeStyle') stroke = value;
        return true;
      },
    },
  ) as CanvasRenderingContext2D;
  paint(ctx);
  return calls;
};

describe.each([
  {
    id: 'playground',
    flakes: 0,
    ground: '#57b65a',
    sun: '#ffd84d',
    cloud: '#f2faff',
    built: { slide: '#ff7a1a', post: '#3f7fd6', pit: '#f2d28b' },
  },
  {
    id: 'winter',
    flakes: 36,
    ground: '#ffffff',
    sun: '#fff1c9',
    cloud: '#f5f8ff',
    built: { slide: '#e0392f', post: '#46588a', pit: '#c9d8f5' },
  },
])('look of the $id theme', ({ id, flakes, ground, sun, cloud, built }) => {
  const theme = themeOf(id);
  const plane = (planeId: PlaneId): Ink[] =>
    PLANES.filter((spec) => spec.id === planeId).flatMap((spec) => inked(paintPlane(theme, spec)));
  const only = (calls: readonly Ink[], name: string): Ink[] => calls.filter((call) => call.name === name);

  it('paints its clouds and sun in its own colours', () => {
    expect([...new Set(only(inked(paintSun(theme, 80)), 'arc').map((c) => c.style))]).toEqual([sun]);
    expect(only(plane('clouds'), 'ellipse').concat(only(plane('clouds'), 'arc'))[0]?.style).toBe(cloud);
  });

  it('colours the slide, the tower posts and the sand pit', () => {
    const box = towerBox(3);
    const track = { left: 0, top: 3, width: 100, height: 100 };
    const points = [
      { x: 0, y: 3, heading: 0, distance: 0 },
      { x: 2, y: 1, heading: 0, distance: 3 },
    ];
    const strokes = inked(paintTrackFront(theme, points, [], track, 10)).map((c) => c.stroke);
    expect(strokes).toContain(built.slide);
    expect(inked(paintTower(theme, box)).map((c) => c.style)).toContain(built.post);
    expect(only(inked(paintProps(theme)), 'fill')[0]?.style).toBe(built.pit);
  });

  it('has puffy clouds', () => {
    const calls = plane('clouds');
    expect(only(calls, 'ellipse')).toEqual([]);
    // three clouds of three puffs, each repeated on both sides of the tile edge
    expect(only(calls, 'arc').filter(({ args }) => (args[2] ?? 0) > 5)).toHaveLength(27);
  });

  it(`has ${String(flakes)} white snowflakes in the sky`, () => {
    const small = only(plane('clouds'), 'arc').filter(({ args }) => (args[2] ?? 0) < 5);
    expect(small).toHaveLength(flakes);
    expect(new Set(small.map((call) => call.style))).toEqual(new Set(flakes ? ['#ffffff'] : []));
  });

  it(`has ${ground} ground`, () => {
    const below = only(plane('stage'), 'fillRect')[1];
    expect(below?.style).toBe(ground);
  });

  it('keeps an 80 dp sun near the top right, wherever the horizon is', () => {
    const screen = { width: 640, height: 360 };
    for (const horizon of [200, 284, 500]) {
      const centre = sunCentre(theme.sunAt, screen, horizon);
      expect(centre.x).toBeCloseTo(499.2);
      expect(centre.y).toBe(100);
    }
    expect(theme.sunAt.size).toBe(80);
  });
});

describe('look of the playground theme', () => {
  const theme = themeOf('playground');
  const plane = (planeId: PlaneId): Ink[] =>
    PLANES.filter((spec) => spec.id === planeId).flatMap((spec) => inked(paintPlane(theme, spec)));
  const only = (calls: readonly Ink[], name: string): Ink[] => calls.filter((call) => call.name === name);

  it('has rolling hills on the horizon, with no tree line, water or reflection', () => {
    for (const planeId of ['farHills', 'nearHills'] as const) {
      const calls = plane(planeId);
      expect(only(calls, 'lineTo').length).toBeGreaterThan(50);
      expect(only(calls, 'quadraticCurveTo')).toEqual([]);
      expect(only(calls, 'fillRect')).toEqual([]);
    }
    expect(HORIZONS[theme.horizon].reflection).toBeUndefined();
    expect([...new Set(only(plane('farHills'), 'fill').map((c) => c.style))]).toEqual(['#b3e0db']);
    expect([...new Set(only(plane('nearHills'), 'fill').map((c) => c.style))]).toEqual(['#aadbc0']);
  });

  it('has nothing behind the slide but its trees and the barrier: no lamp or bench', () => {
    const calls = plane('fence').filter(({ name }) => name === 'fill' || name === 'fillRect');
    expect(new Set(calls.map((c) => c.style))).toEqual(new Set(['#8bcead', '#aeddc6', '#8aa4bd', '#e0f1e3']));
  });

  it('has a picket barrier across the whole tile', () => {
    const posts = only(plane('fence'), 'roundRect');
    expect(posts.map(({ args }) => args[0])).toEqual(Array.from({ length: 20 }, (_, i) => 4 + 24 * i));
  });

  it('has two round trees at a fifth and seven tenths of the tile', () => {
    const calls = plane('fence');
    const discs = only(calls, 'arc').filter(({ args }) => (args[2] ?? 0) > 0);
    // a crown, two side puffs and a light patch to a tree, the second tree at 0.8 of the first
    expect(discs.map(({ args }) => args[0])).toEqual([96, 76, 116, 88, 336, 320, 352, 329.6]);
    [28, 17, 17, 12, 22.4, 13.6, 13.6, 9.6].forEach((radius, i) => {
      expect(discs[i]?.args[2]).toBeCloseTo(radius);
    });
    expect(only(calls, 'lineTo')).toEqual([]);
    expect(only(calls, 'ellipse')).toEqual([]);
  });
});

describe('look of the winter theme', () => {
  const theme = themeOf('winter');
  const specOf = (planeId: PlaneId): { width: number; height: number } => plane(planeId);
  const calls = (planeId: PlaneId): Ink[] =>
    PLANES.filter((spec) => spec.id === planeId).flatMap((spec) => inked(paintPlane(theme, spec)));
  const only = (list: readonly Ink[], name: string): Ink[] => list.filter((call) => call.name === name);
  const styles = (list: readonly Ink[]): unknown[] => [...new Set(list.map((c) => c.style))];

  it('has its own horizon, barrier and props, picked by data alone', () => {
    expect([theme.horizon, theme.barrier, theme.props.map((p) => p.kind)]).toEqual([
      'mountains',
      'snowfence',
      ['sled', 'snowman'],
    ]);
    expect(HORIZONS[theme.horizon].reflection).toBeUndefined();
  });

  it('has snowy peaks far off and a pale forest on a snowy slope near, with no water or outline', () => {
    const far = calls('farHills');
    expect(styles(only(far, 'fill'))).toEqual(['#c3cce3', '#b3bdd8', '#fbfcff', '#ecf1ff']);
    const near = calls('nearHills');
    expect(styles(only(near, 'fill'))).toEqual(['#a9b4d1', '#f3f6fe']);
    for (const list of [far, near]) {
      expect(only(list, 'quadraticCurveTo')).toEqual([]);
      expect(only(list, 'stroke')).toEqual([]);
    }
  });

  it('joins the peaks up across tiles: the ridge starts and ends at the same height and stays in the tile', () => {
    const { width, height } = specOf('farHills');
    const list = record(HORIZONS.mountains.far(theme, width, height));
    const body = list.filter(([name]) => name === 'lineTo').slice(0, 12);
    expect([body[0]?.[1], body[0]?.[2]]).toEqual([0, 0.63 * height]);
    expect(body.at(-1)?.slice(1)).toEqual([width, 0.63 * height]);
    const { left, right, top, bottom } = extent(list);
    expect([left, right]).toEqual([0, width]);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(height);
  });

  it('puts a snow cap on every peak, a zigzag of six corners', () => {
    const { width, height } = specOf('farHills');
    const caps = inked(HORIZONS.mountains.far(theme, width, height)).filter(
      (c) => c.name === 'moveTo' && c.style === '#fbfcff',
    );
    expect(caps).toHaveLength(5);
  });

  it('joins the forest up across tiles and keeps the trees inside the tile', () => {
    const { width, height } = specOf('nearHills');
    const list = record(HORIZONS.mountains.near(theme, width, height));
    const ridge = list.filter(([name, , y]) => name === 'lineTo' && (y ?? 0) < height);
    const slope = ridge.filter(([, x]) => x === 0 || x === width);
    expect(slope).toHaveLength(2);
    expect(slope[0]?.[2]).toBeCloseTo(slope[1]?.[2] ?? Number.NaN);
    const { left, right, top } = extent(list);
    expect([left, right]).toEqual([0, width]);
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it('leaves a clean strip of snow between the forest and the fence', () => {
    const near = specOf('nearHills');
    const fence = specOf('fence');
    const feet = record(HORIZONS.mountains.near(theme, near.width, near.height))
      .filter(([name, , y]) => name === 'moveTo' && (y ?? 0) < near.height)
      .map(([, , y]) => near.height - (y ?? 0));
    const slats = record((ctx) => {
      BARRIERS.snowfence(ctx, theme, fence.width, fence.height);
    }).filter(([name, , , , h]) => name === 'fillRect' && h === 44);
    const fenceTop = fence.height - Math.min(...slats.map(([, , y]) => y ?? 0));
    expect(slats.length).toBeGreaterThan(0);
    expect(Math.min(...feet) - fenceTop).toBeGreaterThanOrEqual(12);
  });

  describe('snow fence', () => {
    const { width, height } = plane('fence');
    const slats = record((ctx) => {
      BARRIERS.snowfence(ctx, theme, width, height);
    }).filter(([name, , , , h]) => name === 'fillRect' && h === 40);

    it('has narrow, tall slats at equal gaps, so that it does not shimmer when the camera moves', () => {
      expect(slats).toHaveLength(30);
      expect(new Set(slats.map(([, , , w]) => w))).toEqual(new Set([6]));
      expect(slats.map(([, x]) => (x ?? 0) % 48)).toEqual(slats.map((_, i) => [12, 24, 36][i % 3]));
    });

    it('joins up across tiles: stays inside the tile and the drift ends where it starts', () => {
      const list = record((ctx) => {
        BARRIERS.snowfence(ctx, theme, width, height);
      });
      const { left, right, top } = extent(list);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
      expect(top).toBeGreaterThanOrEqual(0);
      const [, , startY] = list.find(([name]) => name === 'lineTo') ?? ['lineTo'];
      const curves = list.filter(([name]) => name === 'quadraticCurveTo');
      expect(curves.at(-1)?.slice(3)).toEqual([width, startY]);
    });

    it('has a snow drift at the foot, no outline and no transparency', () => {
      const list = inked((ctx) => {
        BARRIERS.snowfence(ctx, theme, width, height);
      });
      expect(only(list, 'stroke')).toEqual([]);
      expect(styles(only(list, 'fill'))).toContain('#ffffff');
    });
  });

  describe('snowy firs', () => {
    const list = calls('fence').filter((c) => c.name === 'moveTo' || c.name === 'fill');
    const tiers = only(calls('fence'), 'moveTo').filter((c) => c.style === '#98a7d0');
    const caps = only(calls('fence'), 'moveTo').filter((c) => c.style === '#f0f2f8');

    it('have three tiers each, with snow on every one', () => {
      expect(list.length).toBeGreaterThan(0);
      expect(tiers).toHaveLength(theme.trees.length * 3);
      expect(caps).toHaveLength(theme.trees.length * 3);
    });
  });

  describe('props', () => {
    const { width, height } = plane('fence');
    const bare = (kind: 'snowman' | 'sled'): Ink[] =>
      inked((ctx) => {
        PROPS[kind].paint(ctx, theme, 0.5 * width, height);
      });

    it.each(['snowman', 'sled'] as const)(
      'keeps the %s inside the tile, in front of the barrier, with no outline',
      (kind) => {
        expect(PROPS[kind].inFront).toBe(true);
        const { left, right, top } = extent(
          record((ctx) => {
            PROPS[kind].paint(ctx, theme, 0.5 * width, height);
          }),
        );
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(width);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(only(bare(kind), 'stroke')).toEqual([]);
      },
    );

    it('gives the snowman a muted coral scarf and a bluish shadow that parts it from the snow', () => {
      const used = styles(bare('snowman'));
      expect(used).toContain('#c88082');
      expect(used).toContain('#b4c2e8');
    });

    it('draws the sled low, with three seat slats and a runner curled up at the front', () => {
      const list = record((ctx) => {
        PROPS.sled.paint(ctx, theme, 0.5 * width, height);
      });
      const seat = list.filter(([name, , , w]) => name === 'fillRect' && (w ?? 0) >= 60);
      expect(seat).toHaveLength(3);
      expect(list.filter(([name]) => name === 'quadraticCurveTo')).toHaveLength(2);
      const seatLeft = Math.min(...seat.map(([, x = 0]) => x));
      const curl = list.filter(([name, x = 0, y = 0]) => name === 'lineTo' && x < seatLeft && height - 13 - y >= 12);
      expect(curl.length).toBeGreaterThan(0);
      const { top } = extent(list);
      expect(height - 14 - top).toBeLessThanOrEqual(24);
    });
  });

  it('has a sand pit one tone darker than the snow, so that it shows without its outline', () => {
    const lum = (c: number): number => (c >> 16) + ((c >> 8) & 255) + (c & 255);
    expect(lum(theme.ground) - lum(theme.pit)).toBeGreaterThanOrEqual(60);
  });
});

describe('the other themes keep their scenery', () => {
  it.each([
    ['playground', 'hills', 'picket', ['round', 'round'], []],
    ['park', 'lake', 'hedge', ['poplar', 'poplar', 'round', 'round', 'poplar'], ['lamp', 'bench']],
  ] as const)('%s keeps its horizon, barrier, trees and props', (id, horizon, barrier, trees, props) => {
    const theme = themeOf(id);
    expect([theme.horizon, theme.barrier, theme.trees.map((t) => t.kind), theme.props.map((p) => p.kind)]).toEqual([
      horizon,
      barrier,
      trees,
      props,
    ]);
    expect(theme.pit).toBe(0xf2d28b);
  });
});
