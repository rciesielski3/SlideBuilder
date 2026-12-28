import { describe, expect, it, vi } from 'vitest';
import { freshProgress, type Point, type WorldDef } from '../../core';
import { publishState } from '../debugState';
import type { MenuDebugState } from '../debugTypes';
import { fakePurchases, TEST_WORLD, type FakePurchases } from '../testFixtures';
import { UI } from '../theme';
import { menuView } from '../utils/menuView';
import { createNavigator, type Navigator } from '../utils/navigator';
import { MenuScene } from './MenuScene';

vi.mock('phaser', () => ({
  Scene: Object,
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } },
  Math: { Vector2: Object },
}));
vi.mock('../debugState', () => ({ publishState: vi.fn() }));
vi.mock('../backdrop', () => ({
  Backdrop: class {
    draw = vi.fn();
    drawPlanes = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock('../rider', () => ({
  Rider: class {
    draw = vi.fn();
    hide = vi.fn();
    destroy = vi.fn();
    setLook = vi.fn();
  },
}));
vi.mock('../canvasTexture', () => ({
  addCanvasTexture: vi.fn(),
  sceneKey: (_scene: unknown, name: string): string => `menu:${name}`,
}));
vi.mock('../paintPreview', () => ({ paintPreview: (): (() => void) => () => undefined }));
vi.mock('../../platform/safeArea', () => ({ readSafeArea: (): object => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

const SCREEN = { width: 640, height: 360 };
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const world = (id: string, order: number, minStars = 0): WorldDef => ({
  ...TEST_WORLD,
  id,
  order,
  unlock: { minStars },
});
// with the new-world card: two pages of [open, open, locked] and [locked, teaser]
const WORLDS = [TEST_WORLD, world('w2', 2), world('w3', 3, 999), world('w4', 4, 999)];

type Handler = (pointer: object) => void;
interface Shown {
  x: number;
  y: number;
  visible: boolean;
}
interface Tween {
  readonly from: number;
  readonly to: number;
  readonly onUpdate: (tween: { getValue: () => number }) => void;
  readonly onComplete: () => void;
  removed: boolean;
}

const fake = (state: Shown): object => {
  const object: object = new Proxy(state, {
    get: (target, prop): unknown => {
      if (prop in target) return Reflect.get(target, prop);
      return (...args: unknown[]): object => {
        if (prop === 'setPosition') [target.x, target.y] = args as [number, number];
        if (prop === 'setX') [target.x] = args as [number];
        if (prop === 'setVisible') [target.visible] = args as [boolean];
        return object;
      };
    },
  });
  return object;
};

interface Harness {
  readonly scene: MenuScene;
  readonly nav: Navigator;
  readonly show: ReturnType<typeof vi.fn>;
  readonly press: (at: Point) => void;
  readonly move: (dx: number, dy?: number) => void;
  readonly release: (dx?: number, dy?: number, canceled?: boolean) => void;
  readonly centreOf: (id: string) => Point;
  readonly tweens: readonly Tween[];
  readonly tween: () => Tween;
  readonly finish: () => void;
  readonly bakes: readonly string[];
  readonly texts: readonly Shown[];
  readonly removed: readonly unknown[];
  readonly purchases: FakePurchases;
  readonly sheet: (name: string) => Shown;
  readonly resize: () => void;
  readonly shutdown: () => void;
  readonly page: () => number | undefined;
  readonly published: () => MenuDebugState;
}

const setup = (reducedMotion = false): Harness => {
  const show = vi.fn();
  const purchases = fakePurchases();
  const nav: Navigator = createNavigator({
    worlds: WORLDS,
    progress: freshProgress(),
    show,
    pickLanguage: vi.fn(),
    saveProgress: vi.fn(),
    openLink: vi.fn(),
    year: () => 2026,
    purchases: purchases.purchases,
    teaser: true,
  });
  const scene = new MenuScene({ worlds: WORLDS, nav, teaser: true, reducedMotion: (): boolean => reducedMotion });
  const handlers = new Map<string, Handler>();
  const sheets = new Map<string, Shown>();
  const texts: Shown[] = [];
  const tweens: Tween[] = [];
  const bakes: string[] = [];
  const removed: unknown[] = [];
  let resize = (): void => undefined;
  let shutdown = (): void => undefined;
  const chain = (): object => fake({ x: 0, y: 0, visible: true });
  const events = { on: vi.fn(), once: vi.fn(), off: vi.fn() };
  Object.assign(scene, {
    scale: {
      ...SCREEN,
      zoom: 1,
      on: (_name: string, handler: () => void): void => {
        resize = handler;
      },
      off: vi.fn(),
    },
    cameras: { main: chain() },
    make: { graphics: chain, image: chain },
    add: {
      image: (_x: number, _y: number, texture: { key: string }): object => {
        const image = { x: 0, y: 0, visible: true };
        sheets.set(texture.key, image);
        return fake(image);
      },
      text: (): object => {
        const text = { x: 0, y: 0, visible: true };
        texts.push(text);
        return fake(text);
      },
    },
    textures: {
      remove: (texture: unknown): void => void removed.push(texture),
      addDynamicTexture: (key: string): object => {
        const texture: Record<string, unknown> = { key, camera: chain() };
        Object.assign(texture, {
          setSize: () => texture,
          clear: () => texture,
          draw: () => texture,
          render: () => {
            bakes.push(key);
            return texture;
          },
        });
        return texture;
      },
    },
    tweens: {
      addCounter: (config: Omit<Tween, 'removed'>): object => {
        const tween: Tween = { ...config, removed: false };
        tweens.push(tween);
        return {
          remove: (): void => {
            tween.removed = true;
          },
        };
      },
    },
    input: {
      on: (name: string, handler: Handler): void => void handlers.set(name, handler),
      off: vi.fn(),
    },
    game: { events, renderer: events },
    events: {
      once: (_name: string, handler: () => void): void => {
        shutdown = handler;
      },
    },
  });
  scene.create();
  nav.dispatch({ type: 'play' });
  resize();

  const emit = (name: string, pointer: object): void => {
    handlers.get(name)?.(pointer);
  };
  let down = { x: 0, y: 0 };
  const pointer = (x: number, y: number, isDown: boolean, wasCanceled = false): object => ({
    x,
    y,
    isDown,
    wasCanceled,
    // as Phaser: from the point of the press to the current one, whatever the way between
    getDistance: () => Math.hypot(x - down.x, y - down.y),
  });
  const press = ({ x, y }: Point): void => {
    down = { x, y };
    emit('pointerdown', pointer(x, y, true));
  };
  const move = (dx: number, dy = 0): void => {
    emit('pointermove', pointer(down.x + dx, down.y + dy, true));
  };
  const release = (dx = 0, dy = 0, canceled = false): void => {
    emit('pointerup', pointer(down.x + dx, down.y + dy, false, canceled));
  };
  const view = (): ReturnType<typeof menuView> =>
    menuView(nav.state(), WORLDS, freshProgress(), SCREEN, NO_INSETS, true);
  const centreOf = (id: string): Point => {
    const rect = view().base.items.find((i) => i.id === id)?.rect;
    if (!rect) throw new Error(`no ${id} on this page`);
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  };
  const tween = (): Tween => {
    const last = tweens.at(-1);
    if (!last) throw new Error('nothing is settling');
    return last;
  };
  return {
    scene,
    nav,
    show,
    press,
    move,
    release,
    centreOf,
    tweens,
    tween,
    finish: (): void => {
      tween().onComplete();
    },
    bakes,
    texts,
    removed,
    purchases,
    sheet: (name: string): Shown => {
      const found = sheets.get(`menu:${name}`);
      if (!found) throw new Error(`no ${name} sheet`);
      return found;
    },
    resize: (): void => {
      resize();
    },
    shutdown: (): void => {
      shutdown();
    },
    page: (): number | undefined => {
      const state = nav.state();
      return state.screen === 'worldMap' ? state.page : undefined;
    },
    published: (): MenuDebugState => vi.mocked(publishState).mock.lastCall?.[0] as MenuDebugState,
  };
};

const FAR = -200;

describe('world map swipe', () => {
  it('moves the page with the finger and leaves the header and the pager in place', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-60);
    expect(map.sheet('page0').x).toBe(-60);
    expect(map.sheet('page1').x).toBe(SCREEN.width - 60);
    expect(map.sheet('chrome')).toMatchObject({ x: 0, visible: true });
    expect(map.published()).toMatchObject({ page: 0, settled: false });
  });

  it('settles on the next page past the threshold and publishes it once at rest', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.release(FAR);
    expect(map.tween()).toMatchObject({ from: FAR, to: -SCREEN.width });
    expect(map.page()).toBe(0);
    map.tween().onUpdate({ getValue: () => -400 });
    expect(map.sheet('page0').x).toBe(-400);
    map.finish();
    expect(map.page()).toBe(1);
    expect(map.published()).toMatchObject({ page: 1, settled: true });
    expect(map.sheet('page0').x).toBe(0);
    expect(map.sheet('page-1').x).toBe(-SCREEN.width);
    expect(map.show).not.toHaveBeenCalled();
  });

  it('settles from the release alone when a flick sent no move', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.release(FAR);
    expect(map.published()).toMatchObject({ settled: false });
    map.finish();
    expect(map.published()).toMatchObject({ page: 1, settled: true });
  });

  it('returns after a short drag', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-50);
    map.release(-50);
    expect(map.tween()).toMatchObject({ from: -50, to: 0 });
    map.finish();
    expect(map.page()).toBe(0);
    expect(map.published()).toMatchObject({ page: 0, settled: true });
  });

  it('does not open the card a finger swiped out from and back to', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-80);
    map.move(0);
    map.release();
    expect(map.nav.state().screen).toBe('worldMap');
    expect(map.page()).toBe(0);
    expect(map.published()).toMatchObject({ settled: true });
  });

  it('ignores a mostly vertical movement, which is not a tap either', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-10, 60);
    map.move(FAR, 250);
    map.release(FAR, 250);
    expect(map.sheet('page0').x).toBe(0);
    expect(map.tweens).toHaveLength(0);
    expect(map.nav.state().screen).toBe('worldMap');
    expect(map.page()).toBe(0);
  });

  it('resists past the first page and stays there', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(200);
    expect(map.sheet('page0').x).toBe(60);
    map.release(200);
    map.finish();
    expect(map.page()).toBe(0);
  });

  it.each([
    ['a gap between cards', { x: 2, y: 180 }, 0],
    ['a locked card', 'world:w3', 0],
    ['the new-world card', 'soon', 1],
  ] as const)('swipes when the drag starts on %s', (_name, start, from) => {
    const map = setup();
    map.nav.dispatch({ type: 'mapPage', page: from });
    map.resize();
    const dx = from === 0 ? FAR : -FAR;
    map.press(typeof start === 'string' ? map.centreOf(start) : start);
    map.move(dx);
    map.release(dx);
    map.finish();
    expect(map.page()).toBe(1 - from);
  });

  it('snaps back when the pointer is cancelled', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.release(FAR, 0, true);
    expect(map.tween().to).toBe(0);
    map.finish();
    expect(map.page()).toBe(0);
  });

  it('ignores a tap while the page is settling', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-50);
    map.release(-50);
    map.press(map.centreOf('world:tw'));
    map.release();
    expect(map.nav.state().screen).toBe('worldMap');
    map.finish();
    map.press(map.centreOf('world:tw'));
    map.release();
    expect(map.nav.state().screen).toBe('levelSelect');
  });

  it.each([
    ['mid-drag', false],
    ['mid-settle', true],
  ])('drops the motion on Back %s and ignores the rest of the gesture', (_name, released) => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    if (released) map.release(FAR);
    expect(map.scene.handleBack()).toBe(true);
    expect(map.tweens.every((t) => t.removed)).toBe(true);
    map.move(FAR);
    map.release(FAR);
    expect(map.nav.state().screen).toBe('home');
    expect(map.show).not.toHaveBeenCalled();
    expect(map.sheet('page0').visible).toBe(false);
  });

  it.each([
    ['mid-drag', false],
    ['mid-settle', true],
  ])('resets the offsets on a resize %s', (_name, released) => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    if (released) map.release(FAR);
    map.resize();
    expect(map.tweens.every((t) => t.removed)).toBe(true);
    expect(map.sheet('page0').x).toBe(0);
    expect(map.published()).toMatchObject({ page: 0, settled: true });
  });

  it('drops the motion and frees every sheet on shutdown', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.release(FAR);
    map.shutdown();
    expect(map.tween().removed).toBe(true);
    const freed = map.removed.map((texture) => (texture as { key?: string }).key);
    expect(freed).toEqual(expect.arrayContaining([...new Set(map.bakes)]));
  });

  it('bakes nothing from the first move until the page has settled', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    const before = map.bakes.length;
    for (let dx = -10; dx >= FAR; dx -= 10) map.move(dx);
    map.release(FAR);
    map.tween().onUpdate({ getValue: () => -300 });
    expect(map.bakes).toHaveLength(before);
    map.finish();
    expect(map.bakes.length).toBeGreaterThan(before);
  });

  it('bakes a pressed card over the resting page and drops it for a drag', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    expect(map.bakes.at(-1)).toBe('menu:sheet');
    expect(map.sheet('sheet').visible).toBe(true);
    expect(map.sheet('page0').visible).toBe(false);
    expect(map.sheet('chrome').visible).toBe(false);
    const pressed = map.texts.filter((t) => t.visible).map((t) => t.y);
    map.move(-40);
    expect(map.sheet('sheet').visible).toBe(false);
    expect(map.sheet('page0').visible).toBe(true);
    expect(map.sheet('chrome').visible).toBe(true);
    const dropped = map.texts.filter((t) => t.visible).map((t) => t.y);
    expect(new Set(pressed.map((y, i) => y - (dropped[i] ?? y)))).toEqual(new Set([0, UI.press.shift]));
  });

  it('waits for the page to rest before drawing a change that arrived mid-drag', async () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-50);
    const before = map.bakes.length;
    const synced = map.nav.sync();
    map.purchases.sync.at(-1)?.resolve({ status: 'synced', packs: [] });
    await synced;
    expect(map.bakes).toHaveLength(before);
    map.release(-50);
    map.finish();
    expect(map.bakes.length).toBeGreaterThan(before);
  });

  it('slides to the neighbour page from an arrow', () => {
    const map = setup();
    map.press(map.centreOf('page:next'));
    map.release();
    expect(map.tween()).toMatchObject({ from: 0, to: -SCREEN.width });
    expect(map.published()).toMatchObject({ page: 0, settled: false });
    map.finish();
    expect(map.published()).toMatchObject({ page: 1, settled: true });
  });

  it('changes the page at once with reduced motion, from an arrow and from a swipe', () => {
    const map = setup(true);
    map.press(map.centreOf('page:next'));
    map.release();
    expect(map.page()).toBe(1);
    map.press({ x: 2, y: 180 });
    map.move(-FAR);
    map.release(-FAR);
    expect(map.page()).toBe(0);
    map.press({ x: 2, y: 180 });
    map.move(-50);
    map.release(-50);
    expect(map.sheet('page0').x).toBe(0);
    expect(map.tweens).toHaveLength(0);
  });
});
