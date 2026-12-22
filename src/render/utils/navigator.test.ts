import { describe, expect, it, vi, type Mock } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import { createNavigator, type Navigator } from './navigator';

type Show = Mock<(next: string, previous: string) => void>;

const setup = (progress: Progress = freshProgress()): { show: Show; nav: Navigator } => {
  const show: Show = vi.fn();
  return { show, nav: createNavigator({ worlds: [TEST_WORLD], progress, show }) };
};

describe('navigator', () => {
  it('opens on home in the menu scene', () => {
    const { nav } = setup();
    expect(nav.state()).toEqual({ screen: 'home', settingsOpen: false });
    expect(nav.scene()).toBe('menu');
    expect(nav.launch()).toBeUndefined();
  });

  it('stays in the menu scene while moving between menu screens', () => {
    const { nav, show } = setup();
    expect(nav.dispatch({ type: 'play' })).toBe(true);
    expect(nav.dispatch({ type: 'world', worldId: 'tw' })).toBe(true);
    expect(show).not.toHaveBeenCalled();
  });

  it('reports no change for an event the screen ignores', () => {
    const { nav, show } = setup();
    expect(nav.dispatch({ type: 'level', index: 0 })).toBe(false);
    expect(show).not.toHaveBeenCalled();
  });

  it('switches to the ride scene when a level starts and back to the menu when it ends', () => {
    const { nav, show } = setup();
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'tw' });
    nav.dispatch({ type: 'level', index: 0 });
    expect(show).toHaveBeenLastCalledWith('ride', 'menu');
    expect(nav.launch()).toEqual({ ref: { worldId: 'tw', levelIndex: 0 }, progress: freshProgress() });
    nav.dispatch({ type: 'back' });
    expect(show).toHaveBeenLastCalledWith('menu', 'ride');
    expect(nav.state()).toEqual({ screen: 'levelSelect', worldId: 'tw' });
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('hands the latest progress to the next level start', () => {
    const { nav } = setup();
    const updated: Progress = { ...freshProgress(), levels: { t1: { stars: 1, bestScore: 10, attempts: 1 } } };
    nav.setProgress(updated);
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'tw' });
    nav.dispatch({ type: 'level', index: 1 });
    expect(nav.launch()?.progress).toBe(updated);
  });
});
