import { describe, expect, it, vi } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import { createNavigator, type Navigator } from '../utils/navigator';
import { MenuScene } from './MenuScene';

vi.mock('phaser', () => ({
  Scene: Object,
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
}));
vi.mock('../debugState', () => ({ publishState: vi.fn() }));
vi.mock('../../platform/safeArea', () => ({ readSafeArea: (): object => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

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
