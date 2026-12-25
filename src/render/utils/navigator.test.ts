import { describe, expect, it, vi, type Mock } from 'vitest';
import { freshProgress, keysAvailable, recordResult, type Progress, type WorldDef } from '../../core';
import { TEST_WORLD } from '../testFixtures';
import type { ExternalLink } from '../../platform/externalLinks';
import { createNavigator, type Navigator } from './navigator';

const YEAR = 2026;

type Show = Mock<(next: string, previous: string) => void>;

interface Setup {
  readonly show: Show;
  readonly pickLanguage: Mock<(locale: string) => void>;
  readonly saveProgress: Mock<(progress: Progress) => void>;
  readonly openLink: Mock<(link: ExternalLink) => void>;
  readonly nav: Navigator;
}

const setup = (progress: Progress = freshProgress()): Setup => {
  const deps = {
    show: vi.fn(),
    pickLanguage: vi.fn(),
    saveProgress: vi.fn(),
    openLink: vi.fn(),
    year: (): number => YEAR,
  };
  return { ...deps, nav: createNavigator({ worlds: [TEST_WORLD], progress, ...deps }) };
};

describe('navigator', () => {
  it('opens on home in the menu scene', () => {
    const { nav } = setup();
    expect(nav.state()).toEqual({ screen: 'home' });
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

  const played: Progress = {
    ...freshProgress(),
    levels: { t1: { stars: 3, bestScore: 400, attempts: 2 } },
    rewards: ['skin:cap'],
    look: { head: 'cap' },
    keyUnlocked: ['skin:hoodie'],
    packs: ['keys_1'],
  };

  it('saves the picked language and asks for a redraw, also for the language already on', () => {
    const { nav, pickLanguage } = setup();
    nav.dispatch({ type: 'settings' });
    expect(nav.dispatch({ type: 'language', locale: 'en' })).toBe(true);
    expect(nav.dispatch({ type: 'language', locale: 'en' })).toBe(true);
    expect(pickLanguage.mock.calls).toEqual([['en'], ['en']]);
    expect(nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
  });

  it('picks no language outside the settings or under the reset question', () => {
    const { nav, pickLanguage } = setup(played);
    expect(nav.dispatch({ type: 'language', locale: 'en' })).toBe(false);
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'askReset' });
    expect(nav.dispatch({ type: 'language', locale: 'en' })).toBe(false);
    expect(pickLanguage).not.toHaveBeenCalled();
  });

  it('clears and saves the progress after the confirmation, keeping the purchases', () => {
    const { nav, saveProgress, pickLanguage } = setup(played);
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'askReset' });
    expect(nav.dispatch({ type: 'reset' })).toBe(true);
    expect(pickLanguage).not.toHaveBeenCalled();
    const cleared = { ...freshProgress(), keyUnlocked: ['skin:hoodie'], packs: ['keys_1'] };
    expect(nav.progress()).toEqual(cleared);
    expect(saveProgress.mock.calls).toEqual([[cleared]]);
    expect(nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
  });

  it('keeps the progress without the confirmation and after going back from it', () => {
    const { nav, saveProgress } = setup(played);
    nav.dispatch({ type: 'reset' });
    nav.dispatch({ type: 'settings' });
    expect(nav.dispatch({ type: 'reset' })).toBe(false);
    nav.dispatch({ type: 'askReset' });
    nav.dispatch({ type: 'back' });
    expect(nav.dispatch({ type: 'reset' })).toBe(false);
    expect(nav.progress()).toBe(played);
    expect(saveProgress).not.toHaveBeenCalled();
  });

  it('starts the next level from the cleared progress after a reset', () => {
    const { nav } = setup(played);
    nav.dispatch({ type: 'settings' });
    nav.dispatch({ type: 'askReset' });
    nav.dispatch({ type: 'reset' });
    nav.dispatch({ type: 'back' });
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'tw' });
    nav.dispatch({ type: 'level', index: 0 });
    expect(nav.launch()?.progress.levels).toEqual({});
  });
});

describe('wearing things', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const level = { ...first, reward: { kind: 'skin', id: 'cap', when: 'complete' } } as const;
  const world: WorldDef = { ...TEST_WORLD, levels: [level, ...rest] };

  // the menu and the ride write through one store, as main.ts wires them
  const wired = (progress: Progress = freshProgress()): { nav: Navigator; saved: Progress[] } => {
    const saved: Progress[] = [];
    const nav = createNavigator({
      worlds: [world],
      progress,
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: (next) => saved.push(next),
      openLink: vi.fn(),
      year: () => YEAR,
    });
    return { nav, saved };
  };
  const finishRide = (nav: Navigator, saved: Progress[]): void => {
    const { progress } = recordResult(nav.progress(), level, 3, 450);
    nav.setProgress(progress);
    saved.push(progress);
  };

  it('saves a thing the rider owns as soon as it is worn', () => {
    const { nav, saved } = wired({ ...freshProgress(), rewards: ['skin:cap'] });
    nav.dispatch({ type: 'look' });
    expect(nav.dispatch({ type: 'wear', id: 'cap' })).toBe(true);
    expect(nav.progress().look).toEqual({ head: 'cap' });
    expect(saved.at(-1)?.look).toEqual({ head: 'cap' });
  });

  it('saves a hair colour', () => {
    const { nav, saved } = wired();
    nav.dispatch({ type: 'look' });
    nav.dispatch({ type: 'wearColour', colour: 'red' });
    expect(saved.at(-1)?.look).toEqual({ hairColor: 'red' });
  });

  it('wears nothing that is locked, hidden or unknown, and saves nothing for it', () => {
    const { nav, saved } = wired();
    nav.dispatch({ type: 'look' });
    for (const id of ['cap', 'crown', 'pompom-hat', 'nothing']) expect(nav.dispatch({ type: 'wear', id })).toBe(true);
    expect(nav.dispatch({ type: 'wearColour', colour: 'green' })).toBe(true);
    expect(nav.progress()).toEqual(freshProgress());
    expect(saved).toEqual([]);
  });

  it('does not save the thing that is already worn again', () => {
    const { nav, saved } = wired();
    nav.dispatch({ type: 'look' });
    nav.dispatch({ type: 'wear', id: 'none' });
    nav.dispatch({ type: 'wear', id: 'none' });
    expect(saved).toHaveLength(1);
  });

  it('ignores a wear event outside the Look screen', () => {
    const { nav, saved } = wired({ ...freshProgress(), rewards: ['skin:cap'] });
    expect(nav.dispatch({ type: 'wear', id: 'cap' })).toBe(false);
    expect(nav.dispatch({ type: 'wearColour', colour: 'red' })).toBe(false);
    expect(saved).toEqual([]);
  });

  it('keeps a fresh ride result after a change of look and the look after a ride result', () => {
    const lookFirst = wired();
    lookFirst.nav.dispatch({ type: 'look' });
    lookFirst.nav.dispatch({ type: 'wear', id: 'none' });
    finishRide(lookFirst.nav, lookFirst.saved);
    const lastLookFirst = lookFirst.saved.at(-1);
    expect(lastLookFirst?.look).toEqual({ head: 'none' });
    expect(lastLookFirst?.levels.t1?.stars).toBe(3);

    const rideFirst = wired();
    finishRide(rideFirst.nav, rideFirst.saved);
    rideFirst.nav.dispatch({ type: 'look' });
    rideFirst.nav.dispatch({ type: 'wear', id: 'cap' });
    const lastRideFirst = rideFirst.saved.at(-1);
    expect(lastRideFirst?.look).toEqual({ head: 'cap' });
    expect(lastRideFirst?.levels.t1?.stars).toBe(3);
    expect(lastRideFirst?.rewards).toEqual(['skin:cap']);
  });

  it('hands the worn look to the next ride', () => {
    const { nav } = wired({ ...freshProgress(), rewards: ['skin:cap'] });
    nav.dispatch({ type: 'look' });
    nav.dispatch({ type: 'wear', id: 'cap' });
    nav.dispatch({ type: 'back' });
    nav.dispatch({ type: 'play' });
    nav.dispatch({ type: 'world', worldId: 'tw' });
    nav.dispatch({ type: 'level', index: 0 });
    expect(nav.launch()?.progress.look).toEqual({ head: 'cap' });
  });

  describe('the grown-ups area', () => {
    const intoGate = (): ReturnType<typeof setup> => {
      const made = setup();
      made.nav.dispatch({ type: 'settings' });
      made.nav.dispatch({ type: 'gate' });
      return made;
    };
    const type = (nav: Navigator, digits: string): void => {
      for (const digit of digits) nav.dispatch({ type: 'digit', digit });
      nav.dispatch({ type: 'submit' });
    };

    it('opens a link only from inside the area', () => {
      const made = setup();
      for (const event of [{ type: 'settings' }, { type: 'gate' }] as const) made.nav.dispatch(event);
      expect(made.nav.dispatch({ type: 'open', link: 'privacy' })).toBe(false);
      expect(made.openLink).not.toHaveBeenCalled();
      type(made.nav, '1990');
      expect(made.nav.state()).toEqual({ screen: 'adults' });
      expect(made.nav.dispatch({ type: 'open', link: 'contact' })).toBe(true);
      expect(made.openLink.mock.calls).toEqual([['contact']]);
    });

    it('opens nothing when the gate turned the player down, and nothing after Back out of the area', () => {
      const child = intoGate();
      type(child.nav, '2018');
      expect(child.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
      child.nav.dispatch({ type: 'open', link: 'contact' });
      const adult = intoGate();
      type(adult.nav, '1990');
      adult.nav.dispatch({ type: 'back' });
      adult.nav.dispatch({ type: 'open', link: 'privacy' });
      expect(child.openLink).not.toHaveBeenCalled();
      expect(adult.openLink).not.toHaveBeenCalled();
    });

    it('needs a new year for every visit and keeps the year out of the progress it saves', () => {
      const made = intoGate();
      type(made.nav, '1990');
      made.nav.dispatch({ type: 'back' });
      made.nav.dispatch({ type: 'gate' });
      expect(made.nav.state()).toEqual({ screen: 'gate', digits: '' });
      expect(made.saveProgress).not.toHaveBeenCalled();
    });
  });
});

describe('using a key', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const world: WorldDef = {
    ...TEST_WORLD,
    levels: [{ ...first, reward: { kind: 'skin', id: 'cap', when: 'complete' } }, ...rest],
  };
  const wired = (keys: 'keys_1' | 'keys_3'): { nav: Navigator; saved: Progress[] } => {
    const saved: Progress[] = [];
    const nav = createNavigator({
      worlds: [world],
      progress: { ...freshProgress(), packs: [keys] },
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: (next) => saved.push(next),
      openLink: vi.fn(),
      year: () => YEAR,
    });
    nav.dispatch({ type: 'look' });
    return { nav, saved };
  };

  it('spends one key, saves, closes the window and does not wear the thing', () => {
    const { nav, saved } = wired('keys_3');
    nav.dispatch({ type: 'locked', id: 'cap' });
    expect(nav.state()).toEqual({ screen: 'look', tab: 'head', unlocking: 'cap' });
    expect(nav.dispatch({ type: 'useKey' })).toBe(true);
    expect(nav.state()).toEqual({ screen: 'look', tab: 'head' });
    expect(nav.progress().keyUnlocked).toEqual(['skin:cap']);
    expect(keysAvailable(nav.progress())).toBe(2);
    expect(nav.progress().look).toEqual({});
    expect(saved).toEqual([nav.progress()]);
  });

  it('never spends a second key on a double tap', () => {
    const { nav, saved } = wired('keys_3');
    nav.dispatch({ type: 'locked', id: 'cap' });
    nav.dispatch({ type: 'useKey' });
    expect(nav.dispatch({ type: 'useKey' })).toBe(false);
    expect(keysAvailable(nav.progress())).toBe(2);
    expect(saved).toHaveLength(1);
  });

  it('spends nothing when the window is closed with Back or when there is no key', () => {
    const { nav, saved } = wired('keys_1');
    nav.dispatch({ type: 'locked', id: 'cap' });
    nav.dispatch({ type: 'back' });
    expect(nav.dispatch({ type: 'useKey' })).toBe(false);
    expect(nav.progress().keyUnlocked).toEqual([]);
    expect(saved).toEqual([]);
  });

  it('ignores a use event outside the Look screen', () => {
    const { nav, saved } = wired('keys_1');
    nav.dispatch({ type: 'back' });
    expect(nav.dispatch({ type: 'useKey' })).toBe(false);
    expect(saved).toEqual([]);
  });
});
