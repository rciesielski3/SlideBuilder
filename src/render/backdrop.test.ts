import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTrack, TRACK_START, type TrackNode } from '../core';
import { themeOf } from '../content/themes';
import { WORLDS } from '../content/worlds';
import { Backdrop, DEPTH } from './backdrop';
import { HORIZONS } from './paintScenery';
import { PLANES, sunCentre } from './utils/planes';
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

interface Setup {
  backdrop: Backdrop;
  scene: { scale: { zoom: number } };
  added: string[];
  removed: string[];
  depths: Map<string, number>;
  positions: Map<string, { x: number; y: number }>;
}

const setup = (zoom = 0.5, key = 'ride'): Setup => {
  const added: string[] = [];
  const removed: string[] = [];
  const depths = new Map<string, number>();
  const positions = new Map<string, { x: number; y: number }>();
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
    add: { tileSprite: chain, rectangle: chain, image },
  };
  return { backdrop: new Backdrop(scene as never), scene, added, removed, depths, positions };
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
    expect(PLANES).toHaveLength(5);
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
    const planeDepth = (id: string): number => DEPTH.planes + PLANES.findIndex((p) => p.id === id) / PLANES.length;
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
