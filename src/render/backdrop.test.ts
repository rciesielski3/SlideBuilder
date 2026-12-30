import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTrack, TRACK_START, type TrackNode } from '../core';
import { themeOf } from '../content/themes';
import themesJson from '../content/themes.json';
import { WORLDS } from '../content/worlds';
import { Backdrop, DEPTH } from './backdrop';
import { HORIZONS } from './paintScenery';
import { glowFrame } from './utils/glow';
import { archFrame, CEILING, PLANES, sunCentre, texelRatio, textureSize } from './utils/planes';
import { buildView, easeIntoPlayback, INTRO_S } from './utils/view';

const paints = vi.hoisted(() => {
  const painter = (): (() => void) => () => undefined;
  const factory = (): ReturnType<typeof vi.fn> => vi.fn(painter);
  return {
    paintPlane: factory(),
    paintSun: factory(),
    paintTower: factory(),
    paintProps: factory(),
    paintTrackBack: factory(),
    paintTrackFront: factory(),
    paintSkyArch: factory(),
    paintCeiling: factory(),
    paintLode: factory(),
    paintGlow: factory(),
  };
});

vi.mock('phaser', () => ({}));
vi.mock('./paintBackdrop', () => ({
  ...paints,
  propsBox: (): object => ({ width: 100, height: 60 }),
}));
vi.mock('./paintScenery', async (original) => ({
  ...(await original<typeof import('./paintScenery')>()),
  paintReflection: () => (): void => undefined,
}));

const SCREEN = { width: 640, height: 360 };
const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const chain = (): object => {
  const target: Record<string, unknown> = { height: 10 };
  const self: object = new Proxy(target, {
    get: (t, prop: string): unknown => (prop in t ? t[prop] : (): object => self),
  });
  return self;
};

const nodesOf = (...pieces: Parameters<typeof buildTrack>[0]['pieces']): TrackNode[] =>
  buildTrack({ ...TRACK_START, pieces });

interface Tile {
  key: string;
  x: number;
  y: number;
  visible: boolean;
  depth: number;
  tilePositionX: number;
  destroyed: boolean;
}

interface Setup {
  backdrop: Backdrop;
  tiles: Tile[];
  scene: { scale: { zoom: number } };
  added: string[];
  removed: string[];
  depths: Map<string, number>;
  positions: Map<string, { x: number; y: number }>;
  shown: Map<string, boolean>;
  sizes: Map<string, { width: number; height: number }>;
}

const setup = (zoom = 0.5, key = 'ride'): Setup => {
  const added: string[] = [];
  const removed: string[] = [];
  const depths = new Map<string, number>();
  const positions = new Map<string, { x: number; y: number }>();
  const shown = new Map<string, boolean>();
  const sizes = new Map<string, { width: number; height: number }>();
  const tiles: Tile[] = [];
  const tileSprite = (_x: number, _y: number, _w: number, _h: number, key: string): object => {
    const tile: Tile = { key, x: 0, y: 0, visible: true, depth: 0, tilePositionX: 0, destroyed: false };
    tiles.push(tile);
    const self: object = new Proxy(tile, {
      get: (t, prop: string): unknown => {
        if (prop === 'height') return 10;
        if (prop === 'tilePositionX') return t.tilePositionX;
        if (prop === 'setPosition')
          return (x: number, y: number): object => {
            Object.assign(t, { x, y });
            return self;
          };
        if (prop === 'setVisible')
          return (visible: boolean): object => {
            t.visible = visible;
            return self;
          };
        if (prop === 'setDepth')
          return (depth: number): object => {
            t.depth = depth;
            depths.set(key, depth);
            return self;
          };
        if (prop === 'destroy')
          return (): void => {
            t.destroyed = true;
          };
        return (): object => self;
      },
      set: (t, prop: string, value: number): boolean => {
        if (prop === 'tilePositionX') t.tilePositionX = value;
        return true;
      },
    });
    return self;
  };
  const image = (_x: number, _y: number, key: string): object => {
    const self: object = new Proxy(
      {},
      {
        get: (_target, prop: string): unknown => {
          if (prop === 'setDepth')
            return (depth: number): object => {
              depths.set(key, depth);
              return self;
            };
          if (prop === 'setPosition')
            return (x: number, y: number): object => {
              positions.set(key, { x, y });
              return self;
            };
          if (prop === 'setVisible')
            return (visible: boolean): object => {
              shown.set(key, visible);
              return self;
            };
          if (prop === 'setDisplaySize')
            return (width: number, height: number): object => {
              sizes.set(key, { width, height });
              return self;
            };
          return (): object => self;
        },
      },
    );
    return self;
  };
  const scene = {
    sys: { settings: { key } },
    scale: { zoom },
    cameras: { main: { setBackgroundColor: vi.fn() } },
    textures: {
      addCanvas: (key: string): void => {
        added.push(key);
      },
      remove: (key: string): void => {
        removed.push(key);
      },
    },
    add: { tileSprite, rectangle: chain, image },
  };
  return { backdrop: new Backdrop(scene as never), scene, added, removed, depths, positions, shown, sizes, tiles };
};

const drawOn = (backdrop: Backdrop, themeId: string, nodes: TrackNode[], screen = SCREEN): void => {
  backdrop.draw(themeId, buildView(nodes, screen, INSETS), nodes, screen);
};

const nodes = nodesOf('straight', 'curve-down');
const planePaints = (id = 'clouds'): number =>
  paints.paintPlane.mock.calls.filter((call: unknown[]) => (call[1] as { id: string }).id === id).length;
const themeOfWorld = (index: number): string => WORLDS[index]?.theme ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('document', {
    createElement: (): object => ({
      getContext: (): object => ({ scale: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn() }),
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Backdrop textures', () => {
  it('builds exactly one texture per plane plus sun, tower, props and the two first track images', () => {
    const { backdrop, added } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect(added.filter((k) => PLANES.some((p) => k === `ride:backdrop:${p.id}`))).toHaveLength(PLANES.length);
    expect(PLANES).toHaveLength(6);
    expect(added).toEqual(expect.arrayContaining(['ride:backdrop:sun', 'ride:backdrop:tower', 'ride:backdrop:props']));
    expect(added.filter((k) => k.startsWith('ride:backdrop:track'))).toEqual([
      'ride:backdrop:track:back:1',
      'ride:backdrop:track:front:1',
    ]);
  });

  it('puts the far wall behind the near wall, so that the rider fits between them', () => {
    const { backdrop, depths } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect([depths.get('ride:backdrop:track:back:1'), depths.get('ride:backdrop:track:front:1')]).toEqual([
      DEPTH.trackBack,
      DEPTH.trackFront,
    ]);
    expect(DEPTH.trackFront).toBeGreaterThan(DEPTH.trackBack);
  });

  it('paints the background and the tower once while the camera pans and the track does not change', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    const counts = (): number[] => [
      planePaints(),
      ...[paints.paintTower, paints.paintTrackBack].map((f) => f.mock.calls.length),
    ];
    const first = counts();
    for (const width of [640, 700, 844]) drawOn(backdrop, themeOfWorld(0), nodes, { width, height: 360 });
    const view = buildView(nodes, SCREEN, INSETS);
    backdrop.draw(themeOfWorld(0), { ...view, toScreen: (p) => view.toScreen({ x: p.x + 5, y: p.y }) }, nodes, SCREEN);
    expect(counts()).toEqual(first);
    expect(first).toEqual([1, 1, 1]);
  });

  it('repaints the track when the node list changes without a taller tower and keeps the background and the tower', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    drawOn(backdrop, themeOfWorld(0), nodesOf('straight'));
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(2);
    expect(paints.paintTrackFront).toHaveBeenCalledTimes(2);
    expect(planePaints()).toBe(1);
    expect(paints.paintTower).toHaveBeenCalledTimes(1);
  });

  it('paints the track once while the view eases between two zooms at a fixed paint scale', () => {
    const { backdrop } = setup();
    const from = buildView(nodes, SCREEN, INSETS);
    const to = buildView(nodes, SCREEN, { ...INSETS, top: 120, left: 80 });
    expect(to.scale).not.toBe(from.scale);
    const anchor = nodes[0] ?? { x: 0, y: 0 };
    const theme = themeOfWorld(0);
    for (let at = 0; at <= INTRO_S; at += INTRO_S / 30) {
      backdrop.draw(theme, easeIntoPlayback(from, to, anchor, at), nodes, SCREEN, [], to.scale);
    }
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(1);
    expect(paints.paintTrackFront).toHaveBeenCalledTimes(1);
    backdrop.draw(theme, to, nodes, SCREEN, [], undefined);
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(1);
  });

  it('repaints once more after the build view when the first ride frame paints at another scale', () => {
    const { backdrop } = setup();
    const from = buildView(nodes, SCREEN, INSETS);
    const to = buildView(nodes, SCREEN, { ...INSETS, top: 120, left: 80 });
    backdrop.draw(themeOfWorld(0), from, nodes, SCREEN, []);
    backdrop.draw(themeOfWorld(0), from, nodes, SCREEN, [], to.scale);
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(2);
  });

  it('repaints the track at the view scale when no paint scale is given', () => {
    const { backdrop } = setup();
    const view = buildView(nodes, SCREEN, INSETS);
    backdrop.draw(themeOfWorld(0), view, nodes, SCREEN);
    backdrop.draw(themeOfWorld(0), { ...view, scale: view.scale * 1.1 }, nodes, SCREEN);
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(2);
  });

  it('rebuilds the background, tower and track when the theme changes', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    drawOn(backdrop, themeOfWorld(1), nodes);
    expect(themeOfWorld(1)).not.toBe(themeOfWorld(0));
    expect([planePaints(), ...[paints.paintTower, paints.paintTrackBack].map((f) => f.mock.calls.length)]).toEqual([
      2, 2, 2,
    ]);
  });

  it('rebuilds when the pixel ratio changes', () => {
    const { backdrop, scene } = setup(0.5);
    drawOn(backdrop, themeOfWorld(0), nodes);
    scene.scale.zoom = 0.25;
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect(planePaints()).toBe(2);
    expect(paints.paintTrackBack).toHaveBeenCalledTimes(2);
    expect(paints.paintTrackFront).toHaveBeenCalledTimes(2);
  });

  it('fails loudly for an unknown theme', () => {
    const { backdrop } = setup();
    expect(() => {
      drawOn(backdrop, 'nope', nodes);
    }).toThrow('unknown theme nope');
  });

  it('removes every texture on destroy', () => {
    const { backdrop, added, removed } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    backdrop.destroy();
    expect(removed.sort()).toEqual([...added].sort());
  });

  it('keys every texture by its scene, so a menu and a ride never free each other', () => {
    const added: string[] = [];
    const textures = new Set<string>();
    const scene = (key: string): object => ({
      ...setup(0.5, key).scene,
      textures: {
        addCanvas: (k: string): void => {
          added.push(k);
          textures.add(k);
        },
        remove: (k: string): void => void textures.delete(k),
      },
    });
    const menu = new Backdrop(scene('menu') as never);
    const ride = new Backdrop(scene('ride') as never);
    drawOn(menu, themeOfWorld(0), nodes);
    drawOn(ride, themeOfWorld(0), nodes);
    expect(new Set(added).size).toBe(added.length);
    const rideKeys = added.filter((k) => k.startsWith('ride:'));
    menu.destroy();
    expect([...textures].sort()).toEqual(rideKeys.sort());
  });
});

describe('Backdrop planes only', () => {
  it('paints the planes, sun and ground without a tower, props or track', () => {
    const { backdrop, added } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    expect(added).toHaveLength(PLANES.length + 1);
    expect(added.some((k) => /tower|props|track/.test(k))).toBe(false);
    expect(paints.paintTower).not.toHaveBeenCalled();
  });

  it('keeps the planes of the same theme when a menu goes from the showcase to the planes', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect(planePaints()).toBe(1);
    expect(paints.paintTower).toHaveBeenCalledTimes(1);
  });

  it('paints the planes of another world in its own theme', () => {
    const { backdrop } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    backdrop.drawPlanes(themeOfWorld(1), SCREEN, 320);
    const themes = paints.paintPlane.mock.calls.map((call: unknown[]) => call[0]);
    expect(new Set(themes).size).toBe(2);
  });
});

describe('Backdrop sun and reflection', () => {
  const anchored = (anchor: string): string =>
    WORLDS.map((w) => w.theme).find((id) => themeOf(id).sunAt.anchor === anchor) ?? '';
  const mirrored = anchored('horizon');
  const fixed = anchored('top');
  const { reflection } = HORIZONS[themeOf(mirrored).horizon];

  it('keeps the sun at the same height from the top while the horizon moves', () => {
    const { backdrop, positions } = setup();
    for (const horizon of [240, 320]) {
      backdrop.drawPlanes(fixed, SCREEN, horizon);
      expect(positions.get('ride:backdrop:sun')).toEqual(sunCentre(themeOf(fixed).sunAt, SCREEN, horizon));
    }
  });

  it('moves a low sun with the horizon and keeps its reflection under it', () => {
    const { backdrop, positions } = setup();
    for (const horizon of [240, 320]) {
      backdrop.drawPlanes(mirrored, SCREEN, horizon);
      const sun = sunCentre(themeOf(mirrored).sunAt, SCREEN, horizon);
      expect(positions.get('ride:backdrop:sun')).toEqual(sun);
      expect(positions.get('ride:backdrop:reflection')).toEqual({
        x: sun.x,
        y: horizon - (reflection?.aboveDp ?? 0),
      });
    }
  });

  it('draws the reflection over the near plane that holds the water and behind the fence plane', () => {
    const { backdrop, depths } = setup();
    backdrop.drawPlanes(mirrored, SCREEN, 320);
    const planeDepth = (id: string): number => depths.get(`ride:backdrop:${id}`) ?? NaN;
    expect(depths.get('ride:backdrop:reflection')).toBeGreaterThan(planeDepth('nearHills'));
    expect(depths.get('ride:backdrop:reflection')).toBeLessThan(planeDepth('fence'));
  });

  it('adds no texture while a low sun and its reflection move with the horizon', () => {
    const { backdrop, added } = setup();
    backdrop.drawPlanes(mirrored, SCREEN, 240);
    const built = [...added];
    backdrop.drawPlanes(mirrored, SCREEN, 320);
    expect(added).toEqual(built);
  });

  it('has no reflection where the horizon holds no water', () => {
    const { backdrop, added } = setup();
    backdrop.drawPlanes(fixed, SCREEN, 320);
    expect(added).not.toContain('ride:backdrop:reflection');
  });

  it('removes the reflection texture on destroy and when the world changes', () => {
    const { backdrop, added, removed } = setup();
    backdrop.drawPlanes(mirrored, SCREEN, 320);
    backdrop.drawPlanes(fixed, SCREEN, 320);
    expect(removed).toContain('ride:backdrop:reflection');
    backdrop.drawPlanes(mirrored, SCREEN, 320);
    backdrop.destroy();
    expect(removed.sort()).toEqual([...added].sort());
  });
});

describe('Backdrop high clouds', () => {
  const spec = PLANES.find((p) => p.id === 'highClouds');
  if (!spec) throw new Error('highClouds missing');
  const key = 'ride:backdrop:highClouds';
  const themeIds = Object.keys(themesJson);
  const tileOf = (tiles: Tile[]): Tile => {
    const tile = tiles.filter((t) => t.key === key).at(-1);
    if (!tile) throw new Error('no high clouds sprite');
    return tile;
  };
  const sinceHorizon = (horizon: number): number => (horizon - SCREEN.height) * 0.35 - 240;

  it('is one extra plane, 640 by 240 dp at half quality, following the camera at 0.3', () => {
    expect(spec).toMatchObject({ factor: 0.3, rise: 0.35, periodDp: 640, heightDp: 240, quality: 0.5 });
    expect(PLANES.filter((p) => p.rise !== undefined)).toHaveLength(1);
  });

  it.each(themeIds)('stays hidden in menu views whose horizon is on screen, in theme %s', (theme) => {
    const { backdrop, tiles } = setup();
    for (const horizon of [60, SCREEN.height - 60, SCREEN.height]) {
      backdrop.drawPlanes(theme, SCREEN, horizon);
      expect(tileOf(tiles).visible).toBe(false);
    }
  });

  it.each(themeIds)('stays hidden in ground-level ride views, in theme %s', (theme) => {
    const { backdrop, tiles } = setup();
    for (const track of [nodes, nodesOf('straight'), nodesOf('straight', 'curve-down', 'curve-down')]) {
      drawOn(backdrop, theme, track);
      expect(tileOf(tiles).visible).toBe(false);
    }
  });

  it.each(themeIds)('shows once the horizon has dropped below the screen, in theme %s', (theme) => {
    const { backdrop, tiles } = setup();
    backdrop.drawPlanes(theme, SCREEN, SCREEN.height + 200);
    expect(tileOf(tiles).visible).toBe(true);
    backdrop.drawPlanes(theme, SCREEN, SCREEN.height - 1);
    expect(tileOf(tiles).visible).toBe(false);
  });

  it('is hidden again when the horizon is so far down that its band has left the bottom of the screen', () => {
    const { backdrop, tiles } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, SCREEN.height + 5_000);
    expect(tileOf(tiles).visible).toBe(false);
  });

  it('sinks with the horizon at 0.35 of its drop below the screen', () => {
    const { backdrop, tiles } = setup();
    const ys = [600, 800, 1000].map((horizon) => {
      backdrop.drawPlanes(themeOfWorld(0), SCREEN, horizon);
      return tileOf(tiles).y;
    });
    expect(ys).toEqual([600, 800, 1000].map(sinceHorizon));
    expect((ys[2] ?? 0) - (ys[0] ?? 0)).toBeCloseTo(400 * 0.35);
  });

  it('scrolls horizontally at 0.3 of the camera shift', () => {
    const { backdrop, tiles } = setup();
    const view = buildView(nodes, SCREEN, INSETS);
    const tile = (shift: number): number => {
      backdrop.draw(
        themeOfWorld(0),
        { ...view, toScreen: (p) => ({ ...view.toScreen(p), x: view.toScreen(p).x + shift }) },
        nodes,
        SCREEN,
      );
      return tileOf(tiles).tilePositionX;
    };
    const ratio = 1 / 0.5;
    const texture = textureSize(
      { width: spec.periodDp, height: spec.heightDp },
      texelRatio(ratio, spec.quality, { width: spec.periodDp, height: spec.heightDp }),
    );
    const dpPerPixel = spec.periodDp / texture.width;
    const base = view.toScreen({ x: 0, y: 0 }).x;
    const expected = (shift: number): number =>
      (((-((base + shift) * 0.3) / dpPerPixel) % texture.width) + texture.width) % texture.width;
    for (const shift of [0, 10, 100]) expect(tile(shift)).toBeCloseTo(expected(shift));
  });

  it('sits between the sky clouds and the far hills, under everything that stands on the ground', () => {
    const { backdrop, depths } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    const at = (id: string): number => depths.get(`ride:backdrop:${id}`) ?? NaN;
    expect(at('highClouds')).toBeGreaterThan(at('clouds'));
    expect(at('highClouds')).toBeLessThan(at('farHills'));
    const order = PLANES.map((p) => at(p.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('is built once and never repainted while the horizon sinks, the view pans or the screen resizes', () => {
    const { backdrop, added } = setup();
    for (const horizon of [240, 800, 1600]) backdrop.drawPlanes(themeOfWorld(0), SCREEN, horizon);
    for (const width of [640, 844]) drawOn(backdrop, themeOfWorld(0), nodes, { width, height: 360 });
    expect(added.filter((k) => k === key)).toHaveLength(1);
    expect(planePaints('highClouds')).toBe(1);
  });

  it('is rebuilt and the old one freed when the theme changes', () => {
    const { backdrop, tiles, removed } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    const first = tileOf(tiles);
    backdrop.drawPlanes(themeOfWorld(1), SCREEN, 320);
    expect(first.destroyed).toBe(true);
    expect(removed).toContain(key);
    expect(planePaints('highClouds')).toBe(2);
    expect(tileOf(tiles)).not.toBe(first);
    expect(tileOf(tiles).destroyed).toBe(false);
  });

  it('is freed on destroy', () => {
    const { backdrop, tiles, removed } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    backdrop.destroy();
    expect(tileOf(tiles).destroyed).toBe(true);
    expect(removed).toContain(key);
  });
});

describe('Backdrop sky arch', () => {
  const arched = 'rainbow';
  const without = themeOfWorld(0);
  const key = 'ride:backdrop:skyArch';

  const planeDepth = (depths: Map<string, number>, id: string): number => depths.get(`ride:backdrop:${id}`) ?? NaN;

  it('stands with the sun between the far bank and the near one', () => {
    const { backdrop, depths } = setup();
    backdrop.drawPlanes(arched, SCREEN, 320);
    const order = ['farHills', 'skyArch', 'sun', 'nearHills', 'fence'].map((id) => planeDepth(depths, id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });

  it('leaves the sun of a theme without one behind the high clouds and every hill', () => {
    const { backdrop, depths } = setup();
    backdrop.drawPlanes(without, SCREEN, 320);
    expect(planeDepth(depths, 'sun')).toBeGreaterThan(planeDepth(depths, 'clouds'));
    expect(planeDepth(depths, 'sun')).toBeLessThan(planeDepth(depths, 'highClouds'));
    expect(planeDepth(depths, 'sun')).toBe(DEPTH.sun);
  });

  it('is one image behind the sun that follows it', () => {
    const { backdrop, added, depths, positions } = setup();
    backdrop.drawPlanes(arched, SCREEN, 320);
    expect(added.filter((k) => k === key)).toHaveLength(1);
    const depth = depths.get(key) ?? NaN;
    expect(depth).toBeLessThan(planeDepth(depths, 'sun'));
    const { sunAt, skyArch } = themeOf(arched);
    const sun = sunCentre(sunAt, SCREEN, 320);
    if (!skyArch) throw new Error('no arch');
    const frame = archFrame(skyArch, themeOf(arched).stripes?.length ?? 0);
    // images are placed by their middle
    expect(positions.get(key)).toEqual({ x: sun.x, y: sun.y + skyArch.below - frame.centre.y + frame.height / 2 });
  });

  it('is not built for a theme without one', () => {
    const { backdrop, added } = setup();
    backdrop.drawPlanes(without, SCREEN, 320);
    expect(added).not.toContain(key);
    expect(paints.paintSkyArch).not.toHaveBeenCalled();
  });

  it('is freed with the track when the theme changes, and built again on the way back', () => {
    const { backdrop, added, removed } = setup();
    drawOn(backdrop, arched, nodes);
    drawOn(backdrop, without, nodes);
    expect(removed).toEqual(expect.arrayContaining([key, 'ride:backdrop:track:front:1']));
    expect(paints.paintTrackFront.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      themeOf(arched),
      themeOf(without),
    ]);
    drawOn(backdrop, arched, nodes);
    expect(added.filter((k) => k === key)).toHaveLength(2);
  });
});

describe('Backdrop under a roof', () => {
  const roofed = 'mine';
  const key = 'ride:backdrop:ceiling';

  it('hangs the roof above the planes and behind the tower, and builds no sun', () => {
    const { backdrop, tiles, added } = setup();
    backdrop.drawPlanes(roofed, SCREEN, 320);
    const roof = tiles.find((tile) => tile.key === key);
    expect(roof?.depth).toBeGreaterThan(DEPTH.ground);
    expect(roof?.depth).toBeLessThan(DEPTH.tower);
    expect(roof?.y).toBe(-CEILING.tuckDp);
    expect(added).not.toContain('ride:backdrop:sun');
    expect(paints.paintSun).not.toHaveBeenCalled();
  });

  it('sets the finds in the ground, over the stage band and behind the tower, moving with the horizon', () => {
    const { backdrop, tiles } = setup();
    for (const horizon of [240, 320]) {
      backdrop.drawPlanes(roofed, SCREEN, horizon);
      const lode = tiles.find((tile) => tile.key === 'ride:backdrop:lode');
      const stage = tiles.find((tile) => tile.key === 'ride:backdrop:stage');
      expect(lode?.depth).toBeGreaterThan(stage?.depth ?? Number.NaN);
      expect(lode?.depth).toBeLessThan(DEPTH.tower);
      expect(lode?.y).toBeGreaterThan(horizon);
    }
  });

  it('keeps the sun and builds no roof for a theme without one', () => {
    const { backdrop, tiles, added } = setup();
    backdrop.drawPlanes(themeOfWorld(0), SCREEN, 320);
    expect(added).toContain('ride:backdrop:sun');
    expect(tiles.map((tile) => tile.key)).not.toContain(key);
    expect(paints.paintCeiling).not.toHaveBeenCalled();
  });

  it('is freed with the planes', () => {
    const { backdrop, tiles, removed } = setup();
    backdrop.drawPlanes(roofed, SCREEN, 320);
    backdrop.destroy();
    expect(tiles.find((tile) => tile.key === key)?.destroyed).toBe(true);
    expect(removed).toContain(key);
  });
});

describe('Backdrop glow', () => {
  const lit = 'mine';
  const key = 'ride:backdrop:glow';

  it('is one image over the rock walls, behind the boulders and everything nearer', () => {
    const { backdrop, depths } = setup();
    backdrop.drawPlanes(lit, SCREEN, 320);
    for (const id of ['farHills', 'nearHills'])
      expect(DEPTH.glow).toBeGreaterThan(depths.get(`ride:backdrop:${id}`) ?? NaN);
    expect(DEPTH.glow).toBeLessThan(depths.get('ride:backdrop:fence') ?? NaN);
    expect(DEPTH.glow).toBeLessThan(DEPTH.ground);
    expect(depths.get(key)).toBe(DEPTH.glow);
  });

  it('follows the track and is painted once', () => {
    const { backdrop, added, positions, shown, sizes } = setup();
    for (const track of [nodes, nodesOf('straight', 'straight', 'bump')]) {
      drawOn(backdrop, lit, track);
      const { x, y, rx, ry } = glowFrame(track, buildView(track, SCREEN, INSETS), SCREEN);
      expect(positions.get(key)).toEqual({ x, y });
      expect(sizes.get(key)).toEqual({ width: rx * 2, height: ry * 2 });
      expect(shown.get(key)).toBe(true);
    }
    expect(added.filter((k) => k === key)).toHaveLength(1);
    expect(paints.paintGlow).toHaveBeenCalledTimes(1);
  });

  it('is hidden on a screen that shows only the planes, and freed with them', () => {
    const { backdrop, removed, shown } = setup();
    drawOn(backdrop, lit, nodes);
    backdrop.drawPlanes(lit, SCREEN, 320);
    expect(shown.get(key)).toBe(false);
    backdrop.destroy();
    expect(removed).toContain(key);
  });

  it.each(Object.keys(themesJson).filter((id) => themeOf(id).glow === undefined))('is not built for %s', (id) => {
    const { backdrop, added } = setup();
    drawOn(backdrop, id, nodes);
    expect(added).not.toContain(key);
    expect(paints.paintGlow).not.toHaveBeenCalled();
  });
});
