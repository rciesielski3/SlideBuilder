import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTrack, TRACK_START, type TrackNode } from '../core';
import { WORLDS } from '../content/worlds';
import { Backdrop, DEPTH } from './backdrop';
import { PLANES } from './utils/planes';
import { buildView } from './utils/view';

const paints = vi.hoisted(() => {
  const painter = (): (() => void) => () => undefined;
  const factory = (): ReturnType<typeof vi.fn> => vi.fn(painter);
  return {
    paintClouds: factory(),
    paintHills: factory(),
    paintFence: factory(),
    paintStage: factory(),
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
}

const setup = (zoom = 0.5): Setup => {
  const added: string[] = [];
  const removed: string[] = [];
  const depths = new Map<string, number>();
  const image = (_x: number, _y: number, key: string): object => {
    const self: object = new Proxy(
      {},
      {
        get: (_target, prop: string): unknown =>
          prop === 'setDepth'
            ? (depth: number): object => {
                depths.set(key, depth);
                return self;
              }
            : (): object => self,
      },
    );
    return self;
  };
  const scene = {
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
  return { backdrop: new Backdrop(scene as never), scene, added, removed, depths };
};

const drawOn = (backdrop: Backdrop, themeId: string, nodes: TrackNode[], screen = SCREEN): void => {
  backdrop.draw(themeId, buildView(nodes, screen, INSETS), nodes, screen);
};

const nodes = nodesOf('straight', 'curve-down');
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
    expect(added.filter((k) => PLANES.some((p) => k === `backdrop:${p.id}`))).toHaveLength(PLANES.length);
    expect(PLANES).toHaveLength(5);
    expect(added).toEqual(expect.arrayContaining(['backdrop:sun', 'backdrop:tower', 'backdrop:props']));
    expect(added.filter((k) => k.startsWith('backdrop:track'))).toEqual([
      'backdrop:track:back:1',
      'backdrop:track:front:1',
    ]);
  });

  it('puts the far wall behind the near wall, so that the rider fits between them', () => {
    const { backdrop, depths } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect([depths.get('backdrop:track:back:1'), depths.get('backdrop:track:front:1')]).toEqual([
      DEPTH.trackBack,
      DEPTH.trackFront,
    ]);
    expect(DEPTH.trackFront).toBeGreaterThan(DEPTH.trackBack);
  });

  it('paints the background and the tower once while the camera pans and the track does not change', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    const counts = (): number[] =>
      [paints.paintClouds, paints.paintTower, paints.paintTrackBack].map((f) => f.mock.calls.length);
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
    expect(paints.paintClouds).toHaveBeenCalledTimes(1);
    expect(paints.paintTower).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the background, tower and track when the theme changes', () => {
    const { backdrop } = setup();
    drawOn(backdrop, themeOfWorld(0), nodes);
    drawOn(backdrop, themeOfWorld(1), nodes);
    expect(themeOfWorld(1)).not.toBe(themeOfWorld(0));
    expect([paints.paintClouds, paints.paintTower, paints.paintTrackBack].map((f) => f.mock.calls.length)).toEqual([
      2, 2, 2,
    ]);
  });

  it('rebuilds when the pixel ratio changes', () => {
    const { backdrop, scene } = setup(0.5);
    drawOn(backdrop, themeOfWorld(0), nodes);
    scene.scale.zoom = 0.25;
    drawOn(backdrop, themeOfWorld(0), nodes);
    expect(paints.paintClouds).toHaveBeenCalledTimes(2);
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
});
