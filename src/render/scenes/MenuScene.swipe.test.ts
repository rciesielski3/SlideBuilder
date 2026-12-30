import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshProgress, type Point, type WorldDef } from '../../core';
import { publishState } from '../debugState';
import type { MenuDebugState } from '../debugTypes';
import type { SkinCatalogue } from '../../content/skins';
import { fakePurchases, syntheticCatalogue, TEST_WORLD, type FakePurchases } from '../testFixtures';
import { UI } from '../theme';
import { STRINGS } from '../strings';
import { lookParts } from '../utils/lookView';
import { menuView } from '../utils/menuView';
import { createNavigator, type Navigator } from '../utils/navigator';
import { TAP_SLOP_PX } from '../utils/tap';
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
    setCart = vi.fn();
    drawPlanes = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock('../rider', () => ({
  Rider: class {
    draw = vi.fn();
    setCart = vi.fn();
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
const system = vi.hoisted(() => ({ reducedMotion: false }));
vi.mock('../../platform/reducedMotion', () => ({ prefersReducedMotion: (): boolean => system.reducedMotion }));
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
  text?: string;
  crop?: readonly number[];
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
        if (prop === 'setText') [target.text] = args as [string];
        if (prop === 'setCrop') target.crop = args as number[];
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
  readonly release: (dx?: number, dy?: number, canceled?: boolean, event?: string) => void;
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
  readonly listening: () => readonly string[];
}

interface Options {
  readonly worlds?: readonly WorldDef[];
  /** Canvas pixels per dp; the pointer moves in canvas pixels. */
  readonly ratio?: number;
  /** null leaves the setting to the platform. */
  readonly reducedMotion?: boolean | null;
  /** Opens the look screen on this catalogue instead of the world map. */
  readonly catalogue?: SkinCatalogue;
}

const setup = ({ worlds = WORLDS, ratio = 1, reducedMotion = false, catalogue }: Options = {}): Harness => {
  const show = vi.fn();
  const purchases = fakePurchases();
  const nav: Navigator = createNavigator({
    worlds,
    progress: freshProgress(),
    show,
    pickLanguage: vi.fn(),
    saveProgress: vi.fn(),
    openLink: vi.fn(),
    year: () => 2026,
    purchases: purchases.purchases,
    teaser: true,
    ...(catalogue && { catalogue }),
  });
  const scene = new MenuScene({
    worlds,
    nav,
    teaser: true,
    ...(catalogue && { catalogue }),
    ...(reducedMotion !== null && { reducedMotion: (): boolean => reducedMotion }),
  });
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
      width: SCREEN.width * ratio,
      height: SCREEN.height * ratio,
      zoom: 1 / ratio,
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
      off: (name: string, handler: Handler): void => {
        if (handlers.get(name) === handler) handlers.delete(name);
      },
    },
    game: { events, renderer: events },
    events: {
      once: (_name: string, handler: () => void): void => {
        shutdown = handler;
      },
    },
  });
  scene.create();
  nav.dispatch({ type: catalogue ? 'look' : 'play' });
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
  const release = (dx = 0, dy = 0, canceled = false, event = 'pointerup'): void => {
    emit(event, pointer(down.x + dx, down.y + dy, false, canceled));
  };
  const view = (): ReturnType<typeof menuView> =>
    menuView(nav.state(), worlds, nav.progress(), SCREEN, NO_INSETS, true, '', catalogue);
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
    listening: (): readonly string[] => [...handlers.keys()],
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
    expect(map.sheet('page0').x).toBe(0);
    map.release();
    expect(map.nav.state().screen).toBe('worldMap');
    expect(map.page()).toBe(0);
    expect(map.published()).toMatchObject({ settled: true });
  });

  it('ignores a mostly vertical movement, which is not a tap either', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-10, 60);
    map.move(FAR, 20);
    map.release(FAR, 20);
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
    expect(map.tweens).toHaveLength(released ? 1 : 0);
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
    const map = setup({ reducedMotion: true });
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

describe('world map swipe, the rest of the gestures', () => {
  const shownTexts = (map: Harness): Map<string, number> =>
    new Map(map.texts.filter((t) => t.visible && t.text !== undefined).map((t) => [t.text ?? '', t.x]));

  it('moves the texts of the cards with their pages and leaves the header text in place', () => {
    const map = setup();
    const rest = shownTexts(map);
    map.press({ x: 2, y: 180 });
    map.move(-60);
    const dragged = shownTexts(map);
    const moved = (text: string): number => (dragged.get(text) ?? Number.NaN) - (rest.get(text) ?? Number.NaN);
    expect(moved(STRINGS.worlds)).toBe(0);
    expect(moved(TEST_WORLD.name)).toBe(-60);
    expect(moved(STRINGS.newWorld)).toBe(-60);
    expect(rest.get(STRINGS.newWorld)).toBeGreaterThan(SCREEN.width);
  });

  it('settles a drag that was released outside the canvas', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.release(FAR, 0, false, 'pointerupoutside');
    map.finish();
    expect(map.published()).toMatchObject({ page: 1, settled: true });
  });

  it('does not open a card whose press was cancelled before it moved', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.release(0, 0, true);
    expect(map.nav.state().screen).toBe('worldMap');
    expect(map.sheet('sheet').visible).toBe(false);
  });

  it('ignores a tap that started during a settle and ended after it', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(-50);
    map.release(-50);
    map.press(map.centreOf('world:tw'));
    map.finish();
    map.release();
    expect(map.nav.state().screen).toBe('worldMap');
  });

  it('moves the resting page on a swipe that follows a tap on a locked card', () => {
    const map = setup();
    map.press(map.centreOf('world:w3'));
    map.release();
    expect(map.nav.state().screen).toBe('worldMap');
    map.press({ x: 2, y: 180 });
    map.move(-60);
    expect(map.sheet('sheet').visible).toBe(false);
    expect(map.sheet('page0')).toMatchObject({ x: -60, visible: true });
    expect(map.sheet('chrome').visible).toBe(true);
  });

  it.each([
    ['the next', FAR, 2],
    ['the previous', -FAR, 0],
  ])('keeps both neighbours of a middle page ready and swipes to %s one', (_name, dx, to) => {
    const map = setup({ worlds: Array.from({ length: 8 }, (_, i) => world(`m${String(i)}`, i + 1)) });
    map.nav.dispatch({ type: 'mapPage', page: 1 });
    map.resize();
    expect(map.sheet('page-1')).toMatchObject({ x: -SCREEN.width, visible: true });
    expect(map.sheet('page1')).toMatchObject({ x: SCREEN.width, visible: true });
    map.press({ x: 2, y: 180 });
    map.move(dx);
    expect(map.sheet('page0').x).toBe(dx);
    map.release(dx);
    map.finish();
    expect(map.published()).toMatchObject({ page: to, pages: 3, settled: true });
  });

  it('neither swipes nor bakes pages when every card fits one page', () => {
    const map = setup({ worlds: [TEST_WORLD, world('w2', 2)] });
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.release(FAR);
    expect(map.tweens).toHaveLength(0);
    expect(map.published()).toMatchObject({ page: 0, pages: 1, settled: true });
    expect(new Set(map.bakes)).toEqual(new Set(['menu:sheet']));
    map.press(map.centreOf('world:tw'));
    map.release();
    expect(map.nav.state().screen).toBe('levelSelect');
  });

  it('measures the tap slop and the drag in dp on a dense canvas', () => {
    const map = setup({ ratio: 2 });
    const centre = map.centreOf('world:tw');
    const at = { x: 2 * centre.x, y: 2 * centre.y };
    map.press(at);
    map.move(-2 * TAP_SLOP_PX);
    expect(map.published()).toMatchObject({ settled: true });
    map.move(-120);
    expect(map.sheet('page0').x).toBe(-60);
    map.release(-120);
    map.finish();
    map.press(at);
    map.release(2 * TAP_SLOP_PX);
    expect(map.nav.state().screen).toBe('levelSelect');
  });

  it('comes back from a shutdown mid-drag at rest and stops listening to the pointer meanwhile', () => {
    const map = setup();
    map.press(map.centreOf('world:tw'));
    map.move(FAR);
    map.shutdown();
    expect(map.listening()).toEqual([]);
    map.scene.create();
    expect(map.sheet('page0').x).toBe(0);
    expect(map.published()).toMatchObject({ page: 0, settled: true });
    map.press(map.centreOf('world:tw'));
    map.release();
    expect(map.nav.state().screen).toBe('levelSelect');
  });

  it('follows the reduced motion setting of the system when none is injected', () => {
    system.reducedMotion = true;
    onTestFinished(() => {
      system.reducedMotion = false;
    });
    const map = setup({ reducedMotion: null });
    map.press(map.centreOf('page:next'));
    map.release();
    expect(map.tweens).toHaveLength(0);
    expect(map.page()).toBe(1);
  });
});

describe('look screen swipe', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const gives = { ...first, reward: { kind: 'skin' as const, id: 'head-lock', when: 'complete' as const } };
  const worlds = [{ ...TEST_WORLD, levels: [gives, ...rest] }];
  const plain = syntheticCatalogue({ head: 13 });
  // the thing that keys open comes first, so it stands on the first page
  const catalogue: SkinCatalogue = {
    ...plain,
    skins: [{ id: 'head-lock', slot: 'head', key: true, name: { pl: 'x', en: 'x' } }, ...plain.skins],
  };
  const stateOf = (look: Harness): object => look.nav.state();
  const open = (): Harness => setup({ worlds, catalogue });
  const clip = lookParts('head', 0, SCREEN, NO_INSETS, freshProgress(), worlds, catalogue).layout.area;

  it('starts on the page of what is worn and publishes the pages', () => {
    const look = open();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 0 });
    expect(look.published()).toMatchObject({ screen: 'look', page: 0, pages: 3, settled: true });
  });

  it('turns the page with a swipe on the cards without wearing the card it started on or opening the key window', () => {
    const look = open();
    const onLocked = look.centreOf('skin:head-lock');
    look.press(onLocked);
    look.move(FAR);
    look.release(FAR);
    look.finish();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 1 });
    look.press(look.centreOf('skin:head-7'));
    look.move(FAR);
    look.release(FAR);
    look.finish();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 2 });
    expect(look.nav.progress().look).toEqual({});
    expect(look.nav.progress().keyUnlocked).toEqual([]);
  });

  it('moves the pages inside the cards area only and keeps the colours and the header where they are', () => {
    const look = open();
    look.press(look.centreOf('skin:head-1'));
    look.move(-60);
    expect(look.sheet('page0')).toMatchObject({
      x: -60,
      crop: [clip.x + 60, expect.any(Number), clip.width - 60, expect.any(Number)],
    });
    expect(look.sheet('page1')).toMatchObject({
      x: clip.width - 60,
      crop: [clip.x, expect.any(Number), 60, expect.any(Number)],
    });
    expect(look.sheet('chrome')).toMatchObject({ x: 0, visible: true });
    expect(look.published()).toMatchObject({ page: 0, settled: false });
  });

  it('does not turn the page with a drag that starts on a tab or on the preview', () => {
    const look = open();
    look.press(look.centreOf('tab:top'));
    look.move(FAR);
    look.release(FAR);
    expect(look.tweens).toHaveLength(0);
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 0 });
    look.press(look.centreOf('preview'));
    look.move(FAR);
    look.release(FAR);
    expect(look.tweens).toHaveLength(0);
  });

  it('turns the page from an arrow and wears a thing from the page it reached, which stays on its page', () => {
    const look = open();
    look.press(look.centreOf('page:next'));
    look.release();
    expect(look.tween()).toMatchObject({ from: 0, to: -clip.width });
    look.finish();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 1 });
    look.press(look.centreOf('skin:head-7'));
    look.release();
    expect(look.nav.progress().look).toEqual({ head: 'head-7' });
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 1 });
    expect(look.published()).toMatchObject({ page: 1, pages: 3 });
  });

  it('does not change the page when a key window opens and closes', () => {
    const look = open();
    look.press(look.centreOf('skin:head-lock'));
    look.release();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 0, unlocking: 'head-lock' });
    look.press({ x: 1, y: 1 });
    look.move(FAR);
    look.release(FAR);
    expect(look.tweens).toHaveLength(0);
    look.nav.dispatch({ type: 'back' });
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 0 });
  });

  it('does not turn the page with a drag that starts on the colours, which stand among the cards on a narrow screen', () => {
    const look = setup({ worlds, catalogue: syntheticCatalogue({ head: 3, hair: 12 }) });
    look.nav.dispatch({ type: 'lookTab', tab: 'hair' });
    look.press(look.centreOf('colour:red'));
    look.move(FAR);
    look.release(FAR);
    expect(look.tweens).toHaveLength(0);
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'hair', page: 0 });
    look.press(look.centreOf('skin:hair-1'));
    look.move(FAR);
    look.release(FAR);
    look.finish();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'hair', page: 1 });
  });

  it('changes the page at once with reduced motion', () => {
    const look = setup({ worlds, catalogue, reducedMotion: true });
    look.press(look.centreOf('page:next'));
    look.release();
    expect(stateOf(look)).toEqual({ screen: 'look', tab: 'head', page: 1 });
    expect(look.tweens).toHaveLength(0);
  });

  it('neither swipes nor bakes pages when every thing fits one page', () => {
    const look = setup({ worlds, catalogue: syntheticCatalogue({ head: 4 }) });
    look.press(look.centreOf('skin:head-1'));
    look.move(FAR);
    look.release(FAR);
    expect(look.tweens).toHaveLength(0);
    expect(look.published()).toMatchObject({ pages: 1 });
  });
});
