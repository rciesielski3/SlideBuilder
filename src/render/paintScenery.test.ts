import { describe, expect, it } from 'vitest';
import { themeOf, type Theme } from '../content/themes';
import themesJson from '../content/themes.json';
import { WORLDS } from '../content/worlds';
import { paintPlane } from './paintBackdrop';
import { BARRIERS, HORIZONS, paintFence, paintReflection, PROPS, TREES } from './paintScenery';
import { PLANES, type PlaneId } from './utils/planes';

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

  it.each(WORLDS.map((w) => w.theme))('are not clipped by the tile of theme %s', (id) => {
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

describe('scenery elements', () => {
  it.each(Object.keys(themesJson))('have no outline in theme %s', (id) => {
    const theme = themeOf(id);
    const { reflection } = HORIZONS[theme.horizon];
    const calls = PLANES.filter((spec) => spec.id !== 'stage').flatMap((spec) => record(paintPlane(theme, spec)));
    if (reflection) calls.push(...record(paintReflection(theme, reflection)));
    expect(calls.filter(([name]) => name.startsWith('stroke'))).toEqual([]);
  });
});
