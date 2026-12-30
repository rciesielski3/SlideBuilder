import { describe, expect, it, vi } from 'vitest';
import { freshProgress, type Progress, type WorldDef } from '../../core';
import { publishState } from '../debugState';
import { fakePurchases, TEST_WORLD } from '../testFixtures';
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
const textPage = vi.hoisted(() => ({ show: vi.fn(), hide: vi.fn() }));
vi.mock('../textPage', () => ({
  TextPage: class {
    show = textPage.show;
    hide = textPage.hide;
  },
}));
const scenery = vi.hoisted(() => ({
  backdrops: [] as {
    draw: ReturnType<typeof vi.fn>;
    drawPlanes: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }[],
  riders: [] as {
    draw: ReturnType<typeof vi.fn>;
    hide: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    setLook: ReturnType<typeof vi.fn>;
  }[],
  baked: [] as string[],
  live: new Set<string>(),
  sheets: [] as { renders: number; drawn: unknown[][]; sizes: unknown[][]; texture?: object }[],
  graphics: [] as { added: boolean; clears: number; calls: unknown[][] }[],
}));
vi.mock('../backdrop', () => ({
  Backdrop: class {
    draw = vi.fn();
    drawPlanes = vi.fn();
    destroy = vi.fn();
    constructor() {
      scenery.backdrops.push(this);
    }
  },
}));
vi.mock('../rider', () => ({
  Rider: class {
    draw = vi.fn();
    hide = vi.fn();
    destroy = vi.fn();
    setLook = vi.fn();
    constructor() {
      scenery.riders.push(this);
    }
  },
}));
vi.mock('../canvasTexture', () => ({
  addCanvasTexture: (_scene: unknown, key: string): void => {
    scenery.baked.push(key);
    scenery.live.add(key);
  },
  sceneKey: (_scene: unknown, name: string): string => `menu:${name}`,
}));
vi.mock('../paintPreview', () => ({ paintPreview: (): (() => void) => () => undefined }));
vi.mock('../../platform/safeArea', () => ({ readSafeArea: (): object => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const setup = (): {
  scene: MenuScene;
  nav: Navigator;
  show: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
} => {
  const show = vi.fn();
  const play = vi.fn();
  const progress: Progress = freshProgress();
  const nav = createNavigator({
    worlds: [TEST_WORLD],
    progress,
    show,
    pickLanguage: vi.fn(),
    saveProgress: vi.fn(),
    play,
    openLink: vi.fn(),
    year: () => 2026,
    purchases: fakePurchases().purchases,
  });
  return { scene: new MenuScene({ worlds: [TEST_WORLD], nav }), nav, show, play };
};

describe('menu scene back handling', () => {
  it('leaves Back on home to the app so the first press shows the exit hint', () => {
    const { scene, nav } = setup();
    expect(scene.handleBack()).toBe(false);
    expect(nav.state().screen).toBe('home');
  });

  it('goes from the world map to home', () => {
    const { scene, nav } = setup();
    nav.dispatch({ type: 'play' });
    expect(scene.handleBack()).toBe(true);
    expect(nav.state().screen).toBe('home');
  });

  it('goes from the level select to the world map', () => {
    const { scene, nav } = setup();
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'tw' });
    expect(scene.handleBack()).toBe(true);
    expect(nav.state().screen).toBe('worldMap');
  });

  it('never switches scenes while moving inside the menu', () => {
    const { scene, nav, show } = setup();
    nav.dispatch({ type: 'play' });
    scene.handleBack();
    expect(show).not.toHaveBeenCalled();
  });
});

describe('menu scene taps', () => {
  const openLevels = (zoom = 1): ReturnType<typeof setup> & { point: { x: number; y: number } } => {
    const made = setup();
    Object.assign(made.scene, { scale: { width: 640 / zoom, height: 360 / zoom, zoom, on: vi.fn() }, render: vi.fn() });
    made.nav.dispatch({ type: 'play' });
    made.nav.dispatch({ type: 'world', worldId: 'tw' });
    const { base } = menuView(made.nav.state(), [TEST_WORLD], freshProgress(), { width: 640, height: 360 }, NO_INSETS);
    const rect = base.items.find((i) => i.id === 'level:0')?.rect;
    if (!rect) throw new Error('expected a level card');
    const point = { x: (rect.x + rect.width / 2) / zoom, y: (rect.y + rect.height / 2) / zoom };
    return { ...made, point };
  };
  const handlers = (scene: MenuScene): Record<'handlePress' | 'handleTap', (p: object) => void> =>
    scene as unknown as Record<'handlePress' | 'handleTap', (p: object) => void>;
  const released = (point: object): object => ({ ...point, wasCanceled: false, getDistance: () => 0 });

  it('does nothing on a release whose press this scene never saw', () => {
    const { scene, nav, point, show } = openLevels();
    handlers(scene).handleTap(released(point));
    expect(nav.state().screen).toBe('levelSelect');
    expect(show).not.toHaveBeenCalled();
  });

  it('neither presses nor opens anything on the new-world card', () => {
    const park: WorldDef = { ...TEST_WORLD, id: 'w2', order: 2, unlock: { minStars: 0 } };
    const worlds = [TEST_WORLD, park];
    const show = vi.fn();
    const nav = createNavigator({
      worlds,
      progress: freshProgress(),
      show,
      pickLanguage: vi.fn(),
      saveProgress: vi.fn(),
      openLink: vi.fn(),
      year: () => 2026,
      purchases: fakePurchases().purchases,
    });
    const scene = new MenuScene({ worlds, nav, teaser: true });
    const render = vi.fn();
    Object.assign(scene, { scale: { width: 640, height: 360, zoom: 1, on: vi.fn() }, render });
    nav.dispatch({ type: 'play' });
    const view = menuView(nav.state(), worlds, freshProgress(), { width: 640, height: 360 }, NO_INSETS, true);
    const rect = view.base.items.find((i) => i.id === 'soon')?.rect;
    if (!rect) throw new Error('expected the new-world card');
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    handlers(scene).handlePress(point);
    handlers(scene).handleTap(released(point));
    expect(render).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
    expect(nav.state().screen).toBe('worldMap');
  });

  it('plays exactly one tap sound for a card that opens, and none for a level that is still locked', () => {
    const { scene, point, play, nav } = openLevels();
    play.mockClear();
    const { base } = menuView(nav.state(), [TEST_WORLD], freshProgress(), { width: 640, height: 360 }, NO_INSETS);
    const locked = base.items.find((i) => i.id === 'level:1')?.rect;
    if (!locked) throw new Error('expected a second level card');
    const away = { x: locked.x + locked.width / 2, y: locked.y + locked.height / 2 };
    handlers(scene).handlePress(away);
    handlers(scene).handleTap(released(away));
    expect(play).not.toHaveBeenCalled();
    handlers(scene).handlePress(point);
    handlers(scene).handleTap(released(point));
    expect(play.mock.calls).toEqual([['tap']]);
  });

  it('opens the level after a press and release on the same card', () => {
    const { scene, point, show } = openLevels();
    handlers(scene).handlePress(point);
    handlers(scene).handleTap(released(point));
    expect(show).toHaveBeenCalledWith('ride', 'menu');
  });

  it('opens the level for a canvas-pixel tap on a dense screen, with the slop measured in dp', () => {
    const { scene, point, show } = openLevels(0.5);
    handlers(scene).handlePress(point);
    handlers(scene).handleTap({ ...point, wasCanceled: false, getDistance: () => 2 * TAP_SLOP_PX });
    expect(show).toHaveBeenCalledWith('ride', 'menu');
  });

  it('treats a drag longer than the slop in dp as no tap on a dense screen', () => {
    const { scene, point, show } = openLevels(0.5);
    handlers(scene).handlePress(point);
    handlers(scene).handleTap({ ...point, wasCanceled: false, getDistance: () => 2 * TAP_SLOP_PX + 1 });
    expect(show).not.toHaveBeenCalled();
  });
});

describe('menu scene density', () => {
  interface Style {
    resolution?: number;
  }
  const create = (zoom: number, scene: MenuScene = setup().scene): { cameraCalls: unknown[][]; styles: Style[] } => {
    const cameraCalls: unknown[][] = [];
    const styles: Style[] = [];
    const chain: object = new Proxy(() => chain, {
      get: (_t, prop) =>
        prop === 'setStyle'
          ? (style: Style): object => {
              styles.push(style);
              return chain;
            }
          : (): object => chain,
    });
    const camera = {
      setOrigin: (...args: unknown[]): object => {
        cameraCalls.push(['origin', ...args]);
        return camera;
      },
      setZoom: (...args: unknown[]): object => {
        cameraCalls.push(['zoom', ...args]);
        return camera;
      },
    };
    const events = { on: vi.fn(), once: vi.fn(), off: vi.fn() };
    const graphics = (added: boolean): object => {
      const record = { added, clears: 0, calls: [] as unknown[][] };
      scenery.graphics.push(record);
      const self: object = new Proxy(chain, {
        get:
          (_target, prop): ((...args: unknown[]) => object) =>
          (...args) => {
            if (prop === 'clear') {
              record.clears++;
              record.calls = [];
            } else record.calls.push([prop, ...args]);
            return self;
          },
      });
      return self;
    };
    const sheet = { renders: 0, drawn: [] as unknown[][], sizes: [] as unknown[][] };
    const texture = {
      camera: chain,
      setSize: (...size: unknown[]): object => {
        sheet.sizes.push(size);
        return texture;
      },
      clear: (): object => texture,
      draw: (entries: unknown[]): object => {
        sheet.drawn.push(entries);
        return texture;
      },
      render: (): object => {
        sheet.renders++;
        return texture;
      },
    };
    Object.assign(scene, {
      scale: { width: 640 / zoom, height: 360 / zoom, zoom, on: vi.fn(), off: vi.fn() },
      cameras: { main: camera },
      make: { graphics: (_config: object, add: boolean): object => graphics(add), image: (): object => chain },
      add: {
        image: (): object => chain,
        text: (_x: number, _y: number, _text: string, style?: Style): object => {
          if (style) styles.push(style);
          return chain;
        },
      },
      textures: {
        remove: vi.fn((key: string) => scenery.live.delete(key)),
        addDynamicTexture: (): object => {
          scenery.sheets.push(Object.assign(sheet, { texture }));
          return texture;
        },
      },
      input: events,
      game: { events, renderer: events },
      events,
    });
    scene.create();
    return { cameraCalls, styles };
  };
  const render = (scene: MenuScene): void => {
    (scene as unknown as { render: () => void }).render();
  };

  describe('scenery', () => {
    const park: WorldDef = { ...TEST_WORLD, id: 'w2', order: 2, theme: 'park', unlock: { minStars: 0 } };
    const worldsOf = [TEST_WORLD, park];
    const make = (progress: Progress = freshProgress()): { scene: MenuScene; nav: Navigator } => {
      const nav = createNavigator({
        worlds: worldsOf,
        progress,
        show: vi.fn(),
        pickLanguage: vi.fn(),
        saveProgress: vi.fn(),
        openLink: vi.fn(),
        year: () => 2026,
        purchases: fakePurchases().purchases,
      });
      const scene = new MenuScene({ worlds: worldsOf, nav, teaser: true });
      create(1, scene);
      return { scene, nav };
    };

    it('shows the showcase slide with the seated rider on home, in the first world colours', () => {
      make();
      const backdrop = scenery.backdrops.at(-1);
      expect(backdrop?.draw.mock.lastCall?.[0]).toBe(TEST_WORLD.theme);
      expect(backdrop?.drawPlanes).not.toHaveBeenCalled();
      expect(scenery.riders.at(-1)?.draw.mock.lastCall?.[0]).toMatchObject({ kind: 'seated' });
    });

    it('shows only the planes on the world map and in the level select, in the colours of the open world', () => {
      const { scene, nav } = make();
      const backdrop = scenery.backdrops.at(-1);
      nav.dispatch({ type: 'play' });
      render(scene);
      expect(backdrop?.drawPlanes.mock.lastCall?.[0]).toBe(TEST_WORLD.theme);
      expect(scenery.riders.at(-1)?.hide).toHaveBeenCalled();
      nav.dispatch({ type: 'world', worldId: 'w2' });
      render(scene);
      expect(backdrop?.drawPlanes.mock.lastCall?.[0]).toBe('park');
      expect(backdrop?.drawPlanes.mock.lastCall?.[2]).toBe(360 - 40);
    });

    it('bakes each world preview once and reuses it on later renders', () => {
      const { scene, nav } = make();
      nav.dispatch({ type: 'play' });
      scenery.baked.length = 0;
      render(scene);
      const first = [...scenery.baked];
      render(scene);
      render(scene);
      expect(first).toHaveLength(2);
      expect(first.some((key) => key.includes('park:muted'))).toBe(false);
      expect(first.filter((key) => key.includes(':muted:'))).toHaveLength(0);
      expect(scenery.baked).toEqual(first);
    });

    it('bakes each picture of the Look screen once and again only for another look', () => {
      const { scene, nav } = make();
      nav.dispatch({ type: 'look' });
      scenery.baked.length = 0;
      render(scene);
      const first = [...scenery.baked];
      render(scene);
      render(scene);
      expect(first.every((key) => key.startsWith('menu:picture:'))).toBe(true);
      expect(first.filter((key) => key.includes(':scene:'))).toHaveLength(1);
      expect(first.filter((key) => key.includes(':head:'))).toHaveLength(2);
      expect(scenery.baked).toEqual(first);
      nav.dispatch({ type: 'wear', id: 'none' });
      render(scene);
      expect(scenery.baked.length).toBeGreaterThan(first.length);
    });

    it('frees the pictures no view uses, so a hundred changes leave as many textures as the first', () => {
      scenery.live.clear();
      const { scene, nav } = make();
      nav.dispatch({ type: 'look' });
      render(scene);
      const pictures = (): number => [...scenery.live].filter((key) => key.includes(':picture:')).length;
      const first = pictures();
      expect(first).toBeGreaterThan(0);
      for (let i = 0; i < 100; i++) {
        nav.dispatch({ type: 'wear', id: i % 2 === 0 ? 'none' : 'helmet' });
        nav.dispatch({ type: 'wearColour', colour: (['black', 'brown', 'blond', 'red'] as const)[i % 4] ?? 'brown' });
        render(scene);
        nav.dispatch({ type: 'lookTab', tab: (['top', 'hair', 'head'] as const)[i % 3] ?? 'head' });
        render(scene);
        nav.dispatch({ type: 'lookTab', tab: 'head' });
        render(scene);
      }
      expect(pictures()).toBe(first);
      nav.dispatch({ type: 'back' });
      render(scene);
      expect(pictures()).toBe(0);
    });

    it('shows the worn look on the home rider', () => {
      const { nav } = make();
      expect(scenery.riders.at(-1)?.setLook.mock.lastCall?.[0]).toEqual({
        head: 'helmet',
        top: 'tshirt',
        hair: 'short',
        hairColor: 'brown',
      });
      expect(nav.state().screen).toBe('home');
    });

    it('keeps the cards off the display list and bakes them into one texture only when the menu changes', () => {
      scenery.graphics.length = 0;
      const { scene, nav } = make();
      expect(scenery.graphics.length).toBeGreaterThan(0);
      expect(scenery.graphics.every((g) => !g.added)).toBe(true);
      const sheet = scenery.sheets.at(-1);
      (scene as unknown as { update: (time: number, delta: number) => void }).update(0, 16);
      expect(sheet?.renders).toBe(1);
      nav.dispatch({ type: 'play' });
      render(scene);
      expect(sheet?.renders).toBe(2);
      expect(sheet?.drawn.at(-1)).toHaveLength(2 + 2);
      expect(sheet?.sizes.at(-1)).toEqual([640, 360, false]);
      expect(scenery.sheets.at(-1)).toBe(sheet);
    });

    it('bakes the sheet again when a lost WebGL context comes back, and stops listening on shutdown', () => {
      const { scene } = make();
      const { game, events } = scene as unknown as {
        game: { renderer: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> } };
        events: { once: ReturnType<typeof vi.fn> };
      };
      const restore = game.renderer.on.mock.calls.find(([name]) => name === 'restorewebgl')?.[1] as
        (() => void) | undefined;
      const sheet = scenery.sheets.at(-1);
      const before = sheet?.renders ?? 0;
      restore?.();
      expect(sheet?.renders).toBe(before + 1);
      (events.once.mock.lastCall?.[1] as () => void)();
      expect(game.renderer.off).toHaveBeenCalledWith('restorewebgl', restore);
    });

    it('bakes the sheet again for the press feedback and the release', () => {
      const { scene, nav } = make();
      nav.dispatch({ type: 'play' });
      render(scene);
      const sheet = scenery.sheets.at(-1);
      const before = sheet?.renders ?? 0;
      const { base } = menuView(nav.state(), worldsOf, freshProgress(), { width: 640, height: 360 }, NO_INSETS);
      const card = base.items.find((i) => i.id === 'world:tw')?.rect;
      if (!card) throw new Error('expected a world card');
      const point = { x: card.x + 4, y: card.y + 4 };
      const press = scene as unknown as Record<'handlePress' | 'handleTap', (p: object) => void>;
      press.handlePress(point);
      expect(sheet?.renders).toBe(before + 1);
      press.handleTap({ ...point, wasCanceled: false, getDistance: () => 100 });
      expect(sheet?.renders).toBe(before + 2);
    });

    it('bakes the reset question into a sheet of its own only while it is open', () => {
      const { scene, nav } = make({ ...freshProgress(), rewards: ['skin:cap'] });
      const base = scenery.sheets.at(-1);
      nav.dispatch({ type: 'settings' });
      render(scene);
      expect(scenery.sheets.at(-1)).toBe(base);
      const published = (): string[] | undefined => {
        const state = vi.mocked(publishState).mock.lastCall?.[0];
        return state && 'items' in state ? state.items.map((i) => i.id) : undefined;
      };
      expect(published()).toContain('language:0');
      nav.dispatch({ type: 'askReset' });
      const before = base?.renders ?? 0;
      render(scene);
      expect((base?.renders ?? 0) - before).toBe(2);
      expect(published()).toEqual(['reset:confirm', 'reset:cancel']);
      expect(scene.handleBack()).toBe(true);
      expect(published()).toContain('reset');
    });

    it('takes the long text off the screen on leaving its page and on shutdown', () => {
      const { scene, nav } = make();
      const { game, events } = scene as unknown as {
        game: object;
        events: { once: ReturnType<typeof vi.fn> };
      };
      Object.assign(game, { canvas: { parentElement: {} } });
      nav.dispatch({ type: 'settings' });
      nav.dispatch({ type: 'about' });
      nav.dispatch({ type: 'page', page: 'privacy' });
      render(scene);
      expect(textPage.show.mock.lastCall?.[0]).toBe('privacy:pl');
      textPage.hide.mockClear();
      scene.handleBack();
      expect(textPage.hide).toHaveBeenCalledTimes(1);
      (events.once.mock.lastCall?.[1] as () => void)();
      expect(textPage.hide).toHaveBeenCalledTimes(2);
    });

    it('frees the backdrop, the rider, the previews and the card sheet when the scene shuts down', () => {
      const { scene } = make();
      const sheet = scenery.sheets.at(-1);
      const remove = (scene as unknown as { textures: { remove: ReturnType<typeof vi.fn> } }).textures.remove;
      const shutdown = (scene as unknown as { events: { once: ReturnType<typeof vi.fn> } }).events.once.mock
        .lastCall?.[1] as (() => void) | undefined;
      shutdown?.();
      expect(scenery.backdrops.at(-1)?.destroy).toHaveBeenCalled();
      expect(scenery.riders.at(-1)?.destroy).toHaveBeenCalled();
      expect(remove).toHaveBeenCalledWith(sheet?.texture);
    });
  });

  it('zooms the camera to canvas pixels per dp from the top-left corner', () => {
    expect(create(0.5).cameraCalls).toEqual([
      ['origin', 0, 0],
      ['zoom', 2],
    ]);
  });

  it('keeps the camera at zoom 1 on a plain screen', () => {
    expect(create(1).cameraCalls).toContainEqual(['zoom', 1]);
  });

  it('rasterises text at the canvas density', () => {
    const { styles } = create(0.5);
    expect(styles.length).toBeGreaterThan(1);
    expect(styles.every((s) => s.resolution === 2)).toBe(true);
  });

  describe('switches', () => {
    const openSettings = (
      reducedMotion = false,
    ): { scene: MenuScene; nav: Navigator; saved: unknown[]; tap: (id: string) => void } => {
      const saved: unknown[] = [];
      const nav = createNavigator({
        worlds: [TEST_WORLD],
        progress: freshProgress(),
        show: vi.fn(),
        pickLanguage: vi.fn(),
        saveProgress: vi.fn(),
        audio: { sound: true, vibration: true },
        saveSetting: (patch): void => void saved.push(patch),
        openLink: vi.fn(),
        year: () => 2026,
        purchases: fakePurchases().purchases,
      });
      const scene = new MenuScene({ worlds: [TEST_WORLD], nav, reducedMotion: (): boolean => reducedMotion });
      scenery.graphics.length = 0;
      create(1, scene);
      nav.dispatch({ type: 'settings' });
      render(scene);
      const { handlePress, handleTap } = scene as unknown as Record<'handlePress' | 'handleTap', (p: object) => void>;
      const tap = (id: string): void => {
        const view = menuView(
          nav.state(),
          [TEST_WORLD],
          freshProgress(),
          { width: 640, height: 360 },
          NO_INSETS,
          false,
          undefined,
          undefined,
          nav.audio(),
        );
        const rect = view.base.items.find((i) => i.id === id)?.rect;
        if (!rect) throw new Error(`no ${id}`);
        const point = { x: rect.x + 4, y: rect.y + rect.height / 2 };
        handlePress(point);
        handleTap({ ...point, wasCanceled: false, getDistance: () => 0 });
      };
      return { scene, nav, saved, tap };
    };

    /** Where the knobs stand now, the sound one first; undefined with no switch on screen. */
    const knobs = (): number[] =>
      scenery.graphics
        .filter((g) => g.added)
        .flatMap((g) => g.calls.filter(([name]) => name === 'fillCircle').map(([, x]) => x as number));
    const update = (scene: MenuScene, ms: number): void => {
      (scene as unknown as { update: (time: number, delta: number) => void }).update(0, ms);
    };
    const renders = (): number => scenery.sheets.reduce((sum, sheet) => sum + sheet.renders, 0);

    it('slide the knob to the other side over 120 ms, without baking the screen again for it', () => {
      const { scene, tap } = openSettings();
      const [on = 0, other] = knobs();
      tap('sound');
      expect(knobs()).toEqual([on, other]);
      const baked = renders();
      update(scene, 60);
      expect(knobs()[0]).toBeCloseTo(on - 14, 6);
      update(scene, 60);
      update(scene, 60);
      expect(knobs()).toEqual([on - 28, other]);
      expect(renders()).toBe(baked);
    });

    it('turn back from where they are when tapped again, and end as the saved value says', () => {
      const { scene, nav, saved, tap } = openSettings();
      const [on = 0] = knobs();
      tap('sound');
      update(scene, 60);
      tap('sound');
      tap('sound');
      expect(knobs()[0]).toBeCloseTo(on - 14, 6);
      update(scene, 500);
      expect(knobs()[0]).toBe(on - 28);
      expect(saved.at(-1)).toEqual({ sound: nav.audio()?.sound });
      expect(nav.audio()?.sound).toBe(false);
    });

    it('jump there at once when the system asks for reduced motion', () => {
      const { tap } = openSettings(true);
      const [on = 0] = knobs();
      tap('sound');
      expect(knobs()[0]).toBe(on - 28);
    });

    it('stand at their value after a resize, and leave with the screen', () => {
      const { scene, nav, tap } = openSettings();
      const [on = 0] = knobs();
      tap('sound');
      (scene as unknown as { handleResize: () => void }).handleResize();
      expect(knobs()[0]).toBe(on - 28);
      nav.dispatch({ type: 'back' });
      render(scene);
      expect(knobs()).toEqual([]);
    });
  });
});
