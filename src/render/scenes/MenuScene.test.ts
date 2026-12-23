import { describe, expect, it, vi } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import { menuView } from '../utils/menuView';
import { createNavigator, type Navigator } from '../utils/navigator';
import { TAP_SLOP_PX } from '../utils/tap';
import { MenuScene } from './MenuScene';

vi.mock('phaser', () => ({
  Scene: Object,
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
}));
vi.mock('../debugState', () => ({ publishState: vi.fn() }));
vi.mock('../../platform/safeArea', () => ({ readSafeArea: (): object => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const setup = (): { scene: MenuScene; nav: Navigator; show: ReturnType<typeof vi.fn> } => {
  const show = vi.fn();
  const progress: Progress = freshProgress();
  const nav = createNavigator({ worlds: [TEST_WORLD], progress, show });
  return { scene: new MenuScene({ worlds: [TEST_WORLD], nav }), nav, show };
};

describe('menu scene back handling', () => {
  it('leaves Back on home to the app so the first press shows the exit hint', () => {
    const { scene, nav } = setup();
    expect(scene.handleBack()).toBe(false);
    expect(nav.state().screen).toBe('home');
  });

  it('closes the settings placeholder first and keeps the app on home', () => {
    const { scene, nav } = setup();
    nav.dispatch({ type: 'settings' });
    expect(scene.handleBack()).toBe(true);
    expect(nav.state()).toEqual({ screen: 'home', settingsOpen: false });
    expect(scene.handleBack()).toBe(false);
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
  const create = (zoom: number): { cameraCalls: unknown[][]; styles: Style[] } => {
    const { scene } = setup();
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
    Object.assign(scene, {
      scale: { width: 640 / zoom, height: 360 / zoom, zoom, on: vi.fn(), off: vi.fn() },
      cameras: { main: camera },
      add: {
        graphics: (): object => chain,
        text: (_x: number, _y: number, _text: string, style?: Style): object => {
          if (style) styles.push(style);
          return chain;
        },
      },
      input: events,
      game: { events },
      events,
    });
    scene.create();
    return { cameraCalls, styles };
  };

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
});
