import { describe, expect, it, vi, type Mock } from 'vitest';
import type { SoundEvent } from '../../content/sounds';
import { freshProgress, keysAvailable, recordResult, type Progress, type WorldDef } from '../../core';
import { fakePurchases, TEST_WORLD, type FakePurchases } from '../testFixtures';
import type { ExternalLink } from '../../platform/externalLinks';
import type { SyncOutcome } from '../../platform/purchases';
import type { AudioSettings } from './settingsView';
import { createNavigator, type Navigator } from './navigator';

const YEAR = 2026;

type Show = Mock<(next: string, previous: string) => void>;

interface Setup {
  readonly show: Show;
  readonly pickLanguage: Mock<(locale: string) => void>;
  readonly saveSetting: Mock<(patch: Partial<AudioSettings>) => void>;
  readonly saveProgress: Mock<(progress: Progress) => void>;
  readonly play: Mock<(event: SoundEvent) => void>;
  readonly openLink: Mock<(link: ExternalLink) => void>;
  readonly nav: Navigator;
}

const setup = (progress: Progress = freshProgress(), audio?: AudioSettings): Setup => {
  const deps = {
    show: vi.fn(),
    pickLanguage: vi.fn(),
    saveSetting: vi.fn(),
    ...(audio && { audio }),
    saveProgress: vi.fn(),
    play: vi.fn(),
    openLink: vi.fn(),
    year: (): number => YEAR,
    purchases: fakePurchases().purchases,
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

  describe('sounds', () => {
    it('plays one tap for each accepted event and none for an event the screen ignores', () => {
      const { nav, play } = setup();
      nav.dispatch({ type: 'level', index: 0 });
      nav.dispatch({ type: 'askReset' });
      expect(play).not.toHaveBeenCalled();
      nav.dispatch({ type: 'play' });
      expect(play.mock.calls).toEqual([['tap']]);
      nav.dispatch({ type: 'world', worldId: 'tw' });
      expect(play.mock.calls).toEqual([['tap'], ['tap']]);
    });

    it('plays one tap when a level is left, whichever scene asks', () => {
      const { nav, play } = setup();
      nav.dispatch({ type: 'play' });
      nav.dispatch({ type: 'world', worldId: 'tw' });
      nav.dispatch({ type: 'level', index: 0 });
      expect(nav.state().screen).toBe('level');
      play.mockClear();
      nav.dispatch({ type: 'back' });
      expect(play.mock.calls).toEqual([['tap']]);
    });

    it('stays silent for a level that is still locked and for a world that is not open', () => {
      const { nav, play } = setup();
      nav.dispatch({ type: 'play' });
      play.mockClear();
      nav.dispatch({ type: 'world', worldId: 'nowhere' });
      expect(play).not.toHaveBeenCalled();
    });

    it('taps once for a switch and a language, and not for a switch outside the settings', () => {
      const { nav, play } = setup(freshProgress(), { sound: true, vibration: true });
      nav.dispatch({ type: 'toggle', setting: 'sound' });
      expect(play).not.toHaveBeenCalled();
      nav.dispatch({ type: 'settings' });
      play.mockClear();
      nav.dispatch({ type: 'toggle', setting: 'sound' });
      nav.dispatch({ type: 'language', locale: 'en' });
      expect(play.mock.calls).toEqual([['tap'], ['tap']]);
    });

    it('is silent for a reset question with nothing to reset and for wearing what is already worn', () => {
      const { nav, play } = setup();
      nav.dispatch({ type: 'settings' });
      play.mockClear();
      nav.dispatch({ type: 'askReset' });
      expect(play).not.toHaveBeenCalled();
      nav.dispatch({ type: 'back' });
      nav.dispatch({ type: 'look' });
      play.mockClear();
      nav.dispatch({ type: 'wear', id: 'nothing' });
      expect(play).not.toHaveBeenCalled();
    });

    it('is silent when the app comes back and closes the grown-ups area', () => {
      const { nav, play } = setup(freshProgress());
      nav.dispatch({ type: 'settings' });
      nav.dispatch({ type: 'gate' });
      play.mockClear();
      nav.resume();
      expect(nav.state().screen).toBe('settings');
      expect(play).not.toHaveBeenCalled();
    });

    it('makes no sound when the build gives no player', () => {
      const nav = createNavigator({
        worlds: [TEST_WORLD],
        progress: freshProgress(),
        show: vi.fn(),
        pickLanguage: vi.fn(),
        saveProgress: vi.fn(),
        openLink: vi.fn(),
        year: (): number => YEAR,
        purchases: fakePurchases().purchases,
      });
      expect(() => nav.dispatch({ type: 'play' })).not.toThrow();
    });
  });

  describe('sound and vibration switches', () => {
    const ON = { sound: true, vibration: true };

    it('flip at once, save only the changed one, and stay on the settings screen', () => {
      const { nav, saveSetting } = setup(freshProgress(), ON);
      nav.dispatch({ type: 'settings' });
      expect(nav.dispatch({ type: 'toggle', setting: 'sound' })).toBe(true);
      expect(nav.audio()).toEqual({ sound: false, vibration: true });
      expect(nav.dispatch({ type: 'toggle', setting: 'vibration' })).toBe(true);
      expect(nav.dispatch({ type: 'toggle', setting: 'sound' })).toBe(true);
      expect(nav.audio()).toEqual({ sound: true, vibration: false });
      expect(saveSetting.mock.calls).toEqual([[{ sound: false }], [{ vibration: false }], [{ sound: true }]]);
      expect(nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
    });

    it('flip nothing outside the settings or under the reset question', () => {
      const { nav, saveSetting } = setup(played, ON);
      expect(nav.dispatch({ type: 'toggle', setting: 'sound' })).toBe(false);
      nav.dispatch({ type: 'settings' });
      nav.dispatch({ type: 'askReset' });
      expect(nav.dispatch({ type: 'toggle', setting: 'sound' })).toBe(false);
      expect(nav.audio()).toEqual(ON);
      expect(saveSetting).not.toHaveBeenCalled();
    });

    it('flip nothing on the about screen or the grown-ups gate', () => {
      const { nav, saveSetting } = setup(freshProgress(), ON);
      nav.dispatch({ type: 'settings' });
      for (const step of [{ type: 'about' }, { type: 'back' }, { type: 'gate' }] as const) {
        nav.dispatch(step);
        if (step.type === 'back') continue;
        expect(nav.dispatch({ type: 'toggle', setting: 'vibration' }), nav.state().screen).toBe(false);
      }
      expect(nav.audio()).toEqual(ON);
      expect(saveSetting).not.toHaveBeenCalled();
    });

    it('stay as they are when the language changes, and the language stays when they flip', () => {
      const { nav, saveSetting, pickLanguage } = setup(freshProgress(), { sound: false, vibration: true });
      nav.dispatch({ type: 'settings' });
      nav.dispatch({ type: 'language', locale: 'en' });
      expect(nav.audio()).toEqual({ sound: false, vibration: true });
      expect(saveSetting).not.toHaveBeenCalled();
      nav.dispatch({ type: 'toggle', setting: 'sound' });
      expect(pickLanguage.mock.calls).toEqual([['en']]);
    });

    it('are hidden and save nothing when the build gives no values', () => {
      const { nav, saveSetting } = setup();
      nav.dispatch({ type: 'settings' });
      nav.dispatch({ type: 'toggle', setting: 'sound' });
      expect(nav.audio()).toBeUndefined();
      expect(saveSetting).not.toHaveBeenCalled();
    });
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
      purchases: fakePurchases().purchases,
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

    it('closes the gate and the area to the settings when the game comes back, also after a link', () => {
      const gate = intoGate();
      gate.nav.resume();
      expect(gate.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
      const area = intoGate();
      type(area.nav, '1990');
      area.nav.dispatch({ type: 'open', link: 'contact' });
      area.nav.resume();
      expect(area.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
    });

    it('leaves every other screen where it is when the game comes back', () => {
      const made = setup();
      made.nav.dispatch({ type: 'settings' });
      made.nav.resume();
      expect(made.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
      made.nav.dispatch({ type: 'back' });
      made.nav.resume();
      expect(made.nav.state()).toEqual({ screen: 'home' });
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
      purchases: fakePurchases().purchases,
    });
    nav.dispatch({ type: 'look' });
    return { nav, saved };
  };

  it('spends one key, saves, closes the window and does not wear the thing', () => {
    const { nav, saved } = wired('keys_3');
    nav.dispatch({ type: 'locked', id: 'cap' });
    expect(nav.state()).toEqual({ screen: 'look', tab: 'head', page: 0, unlocking: 'cap' });
    expect(nav.dispatch({ type: 'useKey' })).toBe(true);
    expect(nav.state()).toEqual({ screen: 'look', tab: 'head', page: 0 });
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

describe('navigator purchases', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const world: WorldDef = {
    ...TEST_WORLD,
    levels: [{ ...first, reward: { kind: 'skin', id: 'cap', when: 'complete' } }, ...rest],
  };
  const PRICED = { status: 'priced', prices: { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' } } as const;

  interface Shop {
    readonly fake: FakePurchases;
    readonly nav: Navigator;
    readonly saved: Progress[];
    readonly redraws: Mock<() => void>;
  }
  const shop = (progress: Progress = freshProgress()): Shop => {
    const fake = fakePurchases();
    const saved: Progress[] = [];
    const nav = createNavigator({
      worlds: [world],
      progress,
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: (next) => saved.push(next),
      openLink: vi.fn(),
      year: () => YEAR,
      purchases: fake.purchases,
    });
    const redraws = vi.fn<() => void>();
    nav.onChange(redraws);
    return { fake, nav, saved, redraws };
  };
  const intoArea = (nav: Navigator): void => {
    for (const event of [{ type: 'settings' }, { type: 'gate' }] as const) nav.dispatch(event);
    for (const digit of '1990') nav.dispatch({ type: 'digit', digit });
    nav.dispatch({ type: 'submit' });
  };
  const intoKeys = async (setup: Shop): Promise<void> => {
    intoArea(setup.nav);
    setup.nav.dispatch({ type: 'keys' });
    setup.fake.prices[0]?.resolve(PRICED);
    await vi.waitFor(() => {
      expect(setup.nav.state()).toMatchObject({ prices: { status: 'ready' } });
    });
  };
  const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

  it('asks Google Play for nothing until the keys screen opens', () => {
    const { fake, nav } = shop();
    intoArea(nav);
    nav.dispatch({ type: 'back' });
    expect(fake.log).toEqual([]);
    intoArea(nav);
    expect(fake.log).toEqual([]);
    nav.dispatch({ type: 'keys' });
    expect(fake.log).toEqual(['prices']);
  });

  it('asks for the prices again at every visit and keeps none after leaving', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'back' });
    setup.nav.dispatch({ type: 'keys' });
    expect(setup.fake.log).toEqual(['prices', 'prices']);
    expect(setup.nav.state()).toMatchObject({ prices: { status: 'loading' } });
  });

  it('draws the screen again when the prices arrive', async () => {
    const setup = shop();
    await intoKeys(setup);
    expect(setup.redraws).toHaveBeenCalled();
  });

  it('retries the prices only when they were unavailable', async () => {
    const setup = shop();
    intoArea(setup.nav);
    setup.nav.dispatch({ type: 'keys' });
    setup.fake.prices[0]?.resolve({ status: 'unavailable' });
    await vi.waitFor(() => {
      expect(setup.nav.state()).toMatchObject({ prices: { status: 'unavailable' } });
    });
    setup.nav.dispatch({ type: 'retryPrices' });
    setup.nav.dispatch({ type: 'retryPrices' });
    expect(setup.fake.log).toEqual(['prices', 'prices']);
  });

  it('adds the bought pack to the progress and saves it, with no message', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    expect(setup.nav.state()).toMatchObject({ busy: true });
    setup.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
    expect(setup.saved.at(-1)?.packs).toEqual(['keys_1']);
    expect(setup.nav.state()).toMatchObject({ busy: false });
    expect(setup.nav.state()).not.toHaveProperty('message');
    expect(setup.fake.log).toEqual(['prices', 'buy:keys_1']);
  });

  it('starts one purchase however many times the button is tapped', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    expect(setup.nav.dispatch({ type: 'buy', packId: 'keys_1' })).toBe(false);
    expect(setup.nav.dispatch({ type: 'restore' })).toBe(false);
    expect(setup.fake.log).toEqual(['prices', 'buy:keys_1']);
  });

  it('applies a finished purchase to the progress as it is by then, also after the player left', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.nav.dispatch({ type: 'back' });
    setup.nav.dispatch({ type: 'back' });
    setup.nav.setProgress({ ...setup.nav.progress(), rewards: ['skin:other'] });
    setup.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    expect(setup.nav.progress()).toMatchObject({ packs: ['keys_1'], rewards: ['skin:other'] });
    expect(setup.saved.at(-1)).toMatchObject({ packs: ['keys_1'], rewards: ['skin:other'] });
    expect(setup.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
  });

  it('keeps the buttons shut when the screen is opened again while a purchase is still open', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.nav.dispatch({ type: 'back' });
    setup.nav.dispatch({ type: 'keys' });
    expect(setup.nav.state()).toMatchObject({ busy: true });
    setup.fake.buy[0]?.resolve({ status: 'cancelled' });
    await settle();
    expect(setup.nav.state()).toMatchObject({ busy: false });
  });

  it.each([
    ['pending', 'keys.pending', true],
    ['failed', 'keys.failed', true],
    ['unavailable', 'keys.offline', false],
    ['cancelled', undefined, false],
  ] as const)('after a %s purchase shows %s and syncs once more: %s', async (status, message, follows) => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.fake.buy[0]?.resolve({ status });
    await settle();
    expect(setup.nav.progress().packs).toEqual([]);
    expect(setup.nav.state()).toMatchObject({ busy: false, ...(message && { message }) });
    if (!message) expect(setup.nav.state()).not.toHaveProperty('message');
    expect(setup.fake.log).toEqual(follows ? ['prices', 'buy:keys_1', 'sync'] : ['prices', 'buy:keys_1']);
  });

  it('takes the pack of the follow-up sync without a word', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.fake.buy[0]?.resolve({ status: 'pending' });
    await settle();
    setup.fake.sync[0]?.resolve({ status: 'synced', packs: ['keys_1'] });
    await settle();
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
    expect(setup.nav.state()).toMatchObject({ message: 'keys.pending' });
    expect(setup.fake.log.filter((call) => call === 'sync')).toHaveLength(1);
  });

  it('restores: found, not found and unreachable each say their own thing', async () => {
    const found = shop();
    await intoKeys(found);
    found.nav.dispatch({ type: 'restore' });
    found.fake.sync[0]?.resolve({ status: 'synced', packs: ['keys_3'] });
    await settle();
    expect(found.nav.progress().packs).toEqual(['keys_3']);
    expect(found.nav.state()).toMatchObject({ busy: false, message: 'keys.restored' });

    const none = shop({ ...freshProgress(), packs: ['keys_1'] });
    await intoKeys(none);
    none.nav.dispatch({ type: 'restore' });
    none.fake.sync[0]?.resolve({ status: 'synced', packs: [] });
    await settle();
    expect(none.nav.progress().packs).toEqual(['keys_1']);
    expect(none.nav.state()).toMatchObject({ message: 'keys.notFound' });

    const off = shop({ ...freshProgress(), packs: ['keys_1'] });
    await intoKeys(off);
    off.nav.dispatch({ type: 'restore' });
    off.fake.sync[0]?.resolve({ status: 'unavailable' });
    await settle();
    expect(off.nav.progress().packs).toEqual(['keys_1']);
    expect(off.nav.state()).toMatchObject({ message: 'keys.offline' });
    expect(off.saved).toEqual([]);
  });

  it('syncs in the background without a message, takes the packs Play lists and saves them', async () => {
    const setup = shop({ ...freshProgress(), rewards: ['skin:x'] });
    const syncing = setup.nav.sync();
    setup.fake.sync[0]?.resolve({ status: 'synced', packs: ['keys_1', 'unknown_pack'] });
    await syncing;
    expect(setup.nav.progress()).toMatchObject({ packs: ['keys_1'], rewards: ['skin:x'] });
    expect(setup.saved).toHaveLength(1);
    expect(setup.nav.state()).toEqual({ screen: 'home' });
  });

  const syncWith = async (setup: Shop, answer: SyncOutcome): Promise<void> => {
    const done = setup.nav.sync();
    setup.fake.sync[setup.fake.sync.length - 1]?.resolve(answer);
    await done;
  };

  it('saves nothing when a sync lists what the progress already has', async () => {
    const setup = shop({ ...freshProgress(), packs: ['keys_3'] });
    await syncWith(setup, { status: 'synced', packs: ['keys_3'] });
    expect(setup.saved).toEqual([]);
  });

  it('takes a refund away only after two synced answers in a row without the pack', async () => {
    const setup = shop({ ...freshProgress(), packs: ['keys_3'] });
    await syncWith(setup, { status: 'synced', packs: [] });
    expect(setup.nav.progress().packs).toEqual(['keys_3']);
    expect(setup.saved).toEqual([]);
    await syncWith(setup, { status: 'synced', packs: [] });
    expect(setup.nav.progress().packs).toEqual([]);
    expect(setup.saved).toHaveLength(1);
  });

  it('counts an empty answer afresh when the pack was listed in between', async () => {
    const setup = shop({ ...freshProgress(), packs: ['keys_3'] });
    await syncWith(setup, { status: 'synced', packs: [] });
    await syncWith(setup, { status: 'synced', packs: ['keys_3'] });
    await syncWith(setup, { status: 'synced', packs: [] });
    expect(setup.nav.progress().packs).toEqual(['keys_3']);
  });

  it('does not count an answer that never came as an empty one', async () => {
    const setup = shop({ ...freshProgress(), packs: ['keys_3'] });
    await syncWith(setup, { status: 'synced', packs: [] });
    await syncWith(setup, { status: 'unavailable' });
    expect(setup.nav.progress().packs).toEqual(['keys_3']);
    await syncWith(setup, { status: 'synced', packs: [] });
    expect(setup.nav.progress().packs).toEqual([]);
  });

  it('keeps a pack bought in this session through any number of empty answers', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    await syncWith(setup, { status: 'synced', packs: [] });
    await syncWith(setup, { status: 'synced', packs: [] });
    await syncWith(setup, { status: 'synced', packs: [] });
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
  });

  it('changes nothing when Play cannot be reached, and applies a sync to the progress of the moment', async () => {
    const setup = shop({ ...freshProgress(), packs: ['keys_1'] });
    const lost = setup.nav.sync();
    setup.fake.sync[0]?.resolve({ status: 'unavailable' });
    await lost;
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
    expect(setup.saved).toEqual([]);
    const late = setup.nav.sync();
    setup.nav.setProgress({ ...setup.nav.progress(), rewards: ['skin:y'] });
    setup.fake.sync[1]?.resolve({ status: 'synced', packs: ['keys_1', 'keys_3'] });
    await late;
    expect(setup.nav.progress()).toMatchObject({ packs: ['keys_1', 'keys_3'], rewards: ['skin:y'] });
  });

  it('keeps the buttons shut and the pack unlisted when a sync fails or lands while the Play sheet is open', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    const resumed = setup.nav.sync();
    expect(setup.nav.dispatch({ type: 'restore' })).toBe(false);
    setup.fake.sync[0]?.resolve({ status: 'unavailable' });
    await resumed;
    expect(setup.nav.state()).toMatchObject({ busy: true });
    expect(setup.nav.progress().packs).toEqual([]);
    setup.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
    expect(setup.nav.state()).toMatchObject({ busy: false });
    expect(setup.saved).toHaveLength(1);
  });

  it('does not lose a bought pack to a sync whose answer predates the purchase', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    const later = setup.nav.sync();
    setup.fake.sync[0]?.resolve({ status: 'synced', packs: ['keys_1'] });
    await later;
    expect(setup.nav.progress().packs).toEqual(['keys_1']);
  });

  it('closes the keys screen to the settings when the game comes back with no purchase under way', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.resume();
    expect(setup.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
    expect(setup.redraws).toHaveBeenCalled();
  });

  it('keeps the keys screen when the game comes back from the Play sheet, however fast the answer was', async () => {
    const slow = shop();
    await intoKeys(slow);
    slow.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    slow.nav.resume();
    expect(slow.nav.state()).toMatchObject({ screen: 'keys', busy: true });
    slow.fake.buy[0]?.resolve({ status: 'purchased', packId: 'keys_1' });
    await settle();
    expect(slow.nav.state()).toMatchObject({ screen: 'keys', busy: false });

    const quick = shop();
    await intoKeys(quick);
    quick.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    quick.fake.buy[0]?.resolve({ status: 'cancelled' });
    await settle();
    quick.nav.resume();
    expect(quick.nav.state()).toMatchObject({ screen: 'keys', busy: false });
    quick.nav.resume();
    expect(quick.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
  });

  it('closes the keys screen at the next resume after a purchase that never opened the Play sheet', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'buy', packId: 'keys_1' });
    setup.fake.buy[0]?.resolve({ status: 'unavailable' });
    await settle();
    setup.nav.resume();
    expect(setup.nav.state()).toEqual({ screen: 'settings', confirmingReset: false });
  });

  it('keeps the keys screen while a restore is under way', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'restore' });
    setup.nav.resume();
    expect(setup.nav.state()).toMatchObject({ screen: 'keys', busy: true });
  });

  it('syncs when the game comes back', () => {
    const setup = shop();
    setup.nav.resume();
    expect(setup.fake.log).toEqual(['sync']);
  });

  it('starts a new restore after the first one has ended with an unknown failure', async () => {
    const setup = shop();
    await intoKeys(setup);
    setup.nav.dispatch({ type: 'restore' });
    setup.fake.sync[0]?.resolve({ status: 'unavailable' });
    await settle();
    expect(setup.nav.dispatch({ type: 'restore' })).toBe(true);
    expect(setup.fake.log.filter((call) => call === 'sync')).toHaveLength(2);
  });
});

describe('navigator world map page', () => {
  const many: readonly WorldDef[] = Array.from({ length: 4 }, (_, i) => ({
    ...TEST_WORLD,
    id: `m${String(i + 1)}`,
    order: i + 1,
    unlock: { minStars: 0 },
  }));
  const create = (worlds = many): Navigator =>
    createNavigator({
      worlds,
      progress: freshProgress(),
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: vi.fn(),
      openLink: vi.fn(),
      year: () => YEAR,
      purchases: fakePurchases().purchases,
      teaser: true,
    });
  const run = (nav: Navigator, ...events: Parameters<Navigator['dispatch']>[0][]): void => {
    for (const event of events) nav.dispatch(event);
  };
  const playInFirstWorld: Parameters<Navigator['dispatch']>[0][] = [
    { type: 'play' },
    { type: 'mapPage', page: 0 },
    { type: 'world', worldId: 'm1' },
    { type: 'level', index: 0 },
    { type: 'back' },
    { type: 'back' },
    { type: 'back' },
  ];

  it('opens where a level was last entered, not where a world was only looked at', () => {
    const nav = create();
    run(nav, { type: 'play' }, { type: 'mapPage', page: 0 }, { type: 'world', worldId: 'm1' });
    run(nav, { type: 'back' }, { type: 'back' }, { type: 'play' });
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 1 });
    run(nav, { type: 'back' });
    run(nav, ...playInFirstWorld, { type: 'play' });
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 0 });
  });

  it('can turn to a page that only the new-world card fills', () => {
    const nav = create(many.slice(0, 3));
    run(nav, { type: 'play' }, { type: 'mapPage', page: 1 });
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 1 });
  });

  it('forgets the last played world when the progress is reset', () => {
    const nav = create();
    nav.setProgress({ ...freshProgress(), levels: { t1: { stars: 1, bestScore: 0, attempts: 1 } } });
    run(nav, ...playInFirstWorld);
    run(nav, { type: 'settings' }, { type: 'askReset' }, { type: 'reset' }, { type: 'back' }, { type: 'play' });
    expect(nav.state()).toEqual({ screen: 'worldMap', page: 1 });
  });
});
