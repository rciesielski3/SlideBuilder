import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, type Progress, type WorldDef } from '../../core';
import { syntheticCatalogue, TEST_WORLD } from '../testFixtures';
import {
  effectOf,
  handlesBack,
  HOME,
  reduceMenu,
  shopEffect,
  worldAfter,
  type MenuEvent,
  type MenuState,
} from './menuFlow';

const world2: WorldDef = { ...TEST_WORLD, id: 'w2', order: 2, unlock: { minStars: 2 } };
const worlds = [TEST_WORLD, world2];
const fresh = freshProgress();
const withStars = (stars: Record<string, 0 | 1 | 2 | 3>): Progress => ({
  ...fresh,
  levels: Object.fromEntries(Object.entries(stars).map(([id, s]) => [id, { stars: s, bestScore: 0, attempts: 1 }])),
});

const YEAR = 2026;
const step = (state: MenuState, event: MenuEvent, progress: Progress = fresh): MenuState =>
  reduceMenu(state, event, worlds, progress, YEAR);

const worldMap: MenuState = { screen: 'worldMap', page: 0 };
const select: MenuState = { screen: 'levelSelect', worldId: 'tw' };
const playing: MenuState = { screen: 'level', ref: { worldId: 'tw', levelIndex: 1 } };

describe('menu flow transitions', () => {
  it('opens the world map from home with Play', () => {
    expect(step(HOME, { type: 'play' })).toEqual(worldMap);
  });

  it('opens an unlocked world from the map', () => {
    expect(step(worldMap, { type: 'world', worldId: 'tw' })).toEqual(select);
  });

  it('keeps a locked or unknown world closed', () => {
    expect(step(worldMap, { type: 'world', worldId: 'w2' })).toBe(worldMap);
    expect(step(worldMap, { type: 'world', worldId: 'nope' })).toBe(worldMap);
  });

  it('opens a world once the stars of the earlier worlds reach its threshold', () => {
    const progress = withStars({ t1: 2 });
    expect(step(worldMap, { type: 'world', worldId: 'w2' }, progress)).toEqual({
      screen: 'levelSelect',
      worldId: 'w2',
    });
  });

  it('starts an unlocked level from the level select', () => {
    expect(step(select, { type: 'level', index: 0 })).toEqual({
      screen: 'level',
      ref: { worldId: 'tw', levelIndex: 0 },
    });
  });

  it('starts the next level only after the previous one has a star', () => {
    expect(step(select, { type: 'level', index: 1 })).toBe(select);
    expect(step(select, { type: 'level', index: 1 }, withStars({ t1: 1 }))).toEqual(playing);
  });

  it('ignores a level index outside the world', () => {
    expect(step(select, { type: 'level', index: -1 })).toBe(select);
    expect(step(select, { type: 'level', index: TEST_WORLD.levels.length })).toBe(select);
  });

  it('keeps every level closed while its world is still locked', () => {
    const lockedSelect: MenuState = { screen: 'levelSelect', worldId: 'w2' };
    expect(step(lockedSelect, { type: 'level', index: 0 })).toBe(lockedSelect);
  });

  it('ignores events that do not belong to the current screen', () => {
    expect(step(HOME, { type: 'level', index: 0 })).toBe(HOME);
    expect(step(worldMap, { type: 'play' })).toBe(worldMap);
    expect(step(select, { type: 'play' })).toBe(select);
    expect(step(playing, { type: 'world', worldId: 'tw' })).toBe(playing);
  });
});

describe('menu flow back table', () => {
  it('leaves home to the app so the exit hint can show', () => {
    expect(handlesBack(HOME)).toBe(false);
    expect(step(HOME, { type: 'back' })).toBe(HOME);
  });

  it('goes from the world map to home', () => {
    expect(handlesBack(worldMap)).toBe(true);
    expect(step(worldMap, { type: 'back' })).toEqual(HOME);
  });

  it('goes from the level select to the world map', () => {
    expect(handlesBack(select)).toBe(true);
    expect(step(select, { type: 'back' })).toEqual(worldMap);
  });

  it('goes from build, playing and result back to the level select of that world', () => {
    expect(handlesBack(playing)).toBe(true);
    expect(step(playing, { type: 'back' })).toEqual(select);
  });

  it('returns from a level to the level select of its own world, not of the first one', () => {
    const level: MenuState = { screen: 'level', ref: { worldId: 'w2', levelIndex: 0 } };
    expect(step(level, { type: 'back' })).toEqual({ screen: 'levelSelect', worldId: 'w2' });
  });

  it('walks the whole chain back to home', () => {
    let state = step(step(step(HOME, { type: 'play' }), { type: 'world', worldId: 'tw' }), { type: 'level', index: 0 });
    const seen: string[] = [];
    while (handlesBack(state)) {
      state = step(state, { type: 'back' });
      seen.push(state.screen);
    }
    expect(seen).toEqual(['levelSelect', 'worldMap', 'home']);
  });
});

describe('menu flow after the last level of the winter', () => {
  const lastWinter: MenuState = { screen: 'level', ref: { worldId: 'w3', levelIndex: 9 } };
  const stars = (count: number): Progress => ({
    ...fresh,
    levels: Object.fromEntries(
      WORLDS.slice(0, 3)
        .flatMap((w) => w.levels)
        .map((level, i) => [
          level.id,
          { stars: Math.max(0, Math.min(3, count - i * 3)) as 0 | 1 | 2 | 3, bestScore: 0, attempts: 1 },
        ]),
    ),
  });
  const next = (progress: Progress): MenuState => reduceMenu(lastWinter, { type: 'nextWorld' }, WORLDS, progress, YEAR);

  it('opens the level select of the rainbow when it is unlocked', () => {
    expect(next(stars(54))).toEqual({ screen: 'levelSelect', worldId: 'w4' });
  });

  it('returns to the world map while the rainbow is still locked', () => {
    expect(next(stars(53))).toEqual({ screen: 'worldMap', page: 0 });
  });
});

describe('menu flow after the last level of a world', () => {
  const lastLevel: MenuState = { screen: 'level', ref: { worldId: 'tw', levelIndex: 2 } };

  it('opens the level select of the next world when it is unlocked', () => {
    expect(step(lastLevel, { type: 'nextWorld' }, withStars({ t1: 1, t2: 1 }))).toEqual({
      screen: 'levelSelect',
      worldId: 'w2',
    });
  });

  it('returns to the world map when the next world is still locked', () => {
    expect(step(lastLevel, { type: 'nextWorld' })).toEqual(worldMap);
  });

  it('returns to the world map when there is no next world', () => {
    expect(step({ screen: 'level', ref: { worldId: 'w2', levelIndex: 0 } }, { type: 'nextWorld' })).toEqual(worldMap);
  });

  it('is ignored outside a level', () => {
    expect(step(select, { type: 'nextWorld' })).toBe(select);
  });

  it('finds the world after a given one', () => {
    expect(worldAfter(worlds, 'tw')?.id).toBe('w2');
    expect(worldAfter(worlds, 'w2')).toBeUndefined();
    expect(worldAfter(worlds, 'nope')).toBeUndefined();
  });
});

describe('settings flow', () => {
  const settings: MenuState = { screen: 'settings', confirmingReset: false };
  const asking: MenuState = { screen: 'settings', confirmingReset: true };
  const about: MenuState = { screen: 'about' };

  it('goes from home to the settings, the about screen and its two texts', () => {
    expect(step(HOME, { type: 'settings' })).toEqual(settings);
    expect(step(settings, { type: 'about' })).toEqual(about);
    expect(step(about, { type: 'page', page: 'privacy' })).toEqual({ screen: 'privacy' });
    expect(step(about, { type: 'page', page: 'licences' })).toEqual({ screen: 'licences' });
  });

  it.each([
    [asking, settings],
    [{ screen: 'privacy' }, about],
    [{ screen: 'licences' }, about],
    [about, settings],
    [settings, HOME],
  ] as const)('goes back from %j to %j', (from, to) => {
    expect(handlesBack(from)).toBe(true);
    expect(step(from, { type: 'back' })).toEqual(to);
  });

  it('asks before a reset and ignores everything else while asking', () => {
    const played = withStars({ t1: 1 });
    expect(step(settings, { type: 'askReset' }, played)).toEqual(asking);
    expect(step(settings, { type: 'reset' }, played)).toBe(settings);
    expect(step(asking, { type: 'reset' }, played)).toEqual(settings);
    expect(step(asking, { type: 'about' }, played)).toBe(asking);
  });

  it('does not ask for a reset when there is no progress to clear', () => {
    expect(step(settings, { type: 'askReset' })).toBe(settings);
    const bought = { ...fresh, packs: ['keys_1'], keyUnlocked: ['skin:cap'] };
    expect(step(settings, { type: 'askReset' }, bought)).toBe(settings);
  });

  it.each([
    { type: 'settings' },
    { type: 'askReset' },
    { type: 'reset' },
    { type: 'about' },
    { type: 'page', page: 'privacy' },
  ] as const)('ignores %j on the world map', (event) => {
    expect(step(worldMap, event)).toBe(worldMap);
  });
});

describe('look screen flow', () => {
  const look: MenuState = { screen: 'look', tab: 'head', page: 0 };

  it('opens from home on the head tab and goes back home', () => {
    expect(step(HOME, { type: 'look' })).toEqual(look);
    expect(step(look, { type: 'back' })).toBe(HOME);
    expect(handlesBack(look)).toBe(true);
  });

  it('switches tabs and ignores the tab that is open', () => {
    expect(step(look, { type: 'lookTab', tab: 'hair' })).toEqual({ screen: 'look', tab: 'hair', page: 0 });
    expect(step(look, { type: 'lookTab', tab: 'head' })).toBe(look);
    expect(step({ screen: 'look', tab: 'hair', page: 0 }, { type: 'back' })).toBe(HOME);
  });

  it.each([{ type: 'look' }, { type: 'lookTab', tab: 'top' }, { type: 'wear', id: 'cap' }] as const)(
    'ignores %j away from the screen that handles it',
    (event) => {
      for (const state of [worldMap, select, playing, { screen: 'settings', confirmingReset: false } as MenuState]) {
        expect(step(state, event)).toBe(state);
      }
    },
  );

  it('does not move on a wear event, which only the navigator carries out', () => {
    expect(step(look, { type: 'wear', id: 'cap' })).toBe(look);
    expect(step(look, { type: 'wearColour', colour: 'red' })).toBe(look);
  });

  it('opens from nowhere but home', () => {
    expect(step(worldMap, { type: 'look' })).toBe(worldMap);
    expect(step({ screen: 'settings', confirmingReset: false }, { type: 'look' })).toEqual({
      screen: 'settings',
      confirmingReset: false,
    });
  });
});

describe('the gate to the grown-ups area', () => {
  const settings: MenuState = { screen: 'settings', confirmingReset: false };
  const asking: MenuState = { screen: 'settings', confirmingReset: true };
  const typed = (digits: string): MenuState => ({ screen: 'gate', digits });
  const enter = (state: MenuState, digits: string): MenuState =>
    Array.from(digits).reduce((at, digit) => step(at, { type: 'digit', digit }), state);

  it('opens from the settings with an empty year, and not under the reset question or from elsewhere', () => {
    expect(step(settings, { type: 'gate' })).toEqual(typed(''));
    expect(step(asking, { type: 'gate' })).toBe(asking);
    expect(step(HOME, { type: 'gate' })).toBe(HOME);
    expect(step({ screen: 'about' }, { type: 'gate' })).toEqual({ screen: 'about' });
  });

  it('leaves the gate, the area and the keys screen for the settings, and no other screen', () => {
    const keys: MenuState = { screen: 'keys', prices: { status: 'loading' }, busy: true };
    for (const state of [typed('19'), { screen: 'adults' }, keys] as const) {
      expect(step(state, { type: 'leaveArea' })).toEqual(settings);
    }
    for (const state of [HOME, asking, { screen: 'about' }, { screen: 'look', tab: 'head', page: 0 }] as const) {
      expect(step(state, { type: 'leaveArea' })).toBe(state);
    }
  });

  it('takes at most four digits and ignores anything that is not one', () => {
    expect(enter(typed(''), '19')).toEqual(typed('19'));
    expect(enter(typed(''), '19876')).toEqual(typed('1987'));
    expect(step(typed('1'), { type: 'digit', digit: 'a' })).toEqual(typed('1'));
    expect(step(typed('1'), { type: 'digit', digit: '12' })).toEqual(typed('1'));
    expect(step(settings, { type: 'digit', digit: '1' })).toBe(settings);
  });

  it('erases the last digit and has nothing to erase from an empty year', () => {
    expect(step(typed('198'), { type: 'erase' })).toEqual(typed('19'));
    expect(step(typed(''), { type: 'erase' })).toEqual(typed(''));
  });

  it('waits for the fourth digit before it judges', () => {
    expect(step(typed('200'), { type: 'submit' })).toEqual(typed('200'));
  });

  it('lets an adult in and sends the others back to the settings without a trace of the year', () => {
    expect(step(typed('1987'), { type: 'submit' })).toEqual({ screen: 'adults' });
    expect(step(typed('2008'), { type: 'submit' })).toEqual({ screen: 'adults' });
    expect(step(typed('2009'), { type: 'submit' })).toEqual(settings);
    expect(step(typed('2030'), { type: 'submit' })).toEqual(settings);
    expect(step(typed('0000'), { type: 'submit' })).toEqual(settings);
  });

  it('lets nobody in when it is given no year', () => {
    expect(reduceMenu(typed('1987'), { type: 'submit' }, worlds, fresh)).toEqual(settings);
  });

  it('does not let a submit from any other screen into the area', () => {
    expect(step(settings, { type: 'submit' })).toBe(settings);
    expect(step(HOME, { type: 'submit' })).toBe(HOME);
  });

  it('closes the gate and the area with Back, one step at a time, and the area stays shut after that', () => {
    expect(step(typed('19'), { type: 'back' })).toEqual(settings);
    expect(step({ screen: 'adults' }, { type: 'back' })).toEqual(settings);
    expect(handlesBack(typed(''))).toBe(true);
    expect(handlesBack({ screen: 'adults' })).toBe(true);
  });

  it('leaves the area only through Back, and cannot jump into it from the settings', () => {
    const adults: MenuState = { screen: 'adults' };
    for (const event of [{ type: 'settings' }, { type: 'about' }, { type: 'play' }, { type: 'gate' }] as const)
      expect(step(adults, event)).toBe(adults);
    expect(step(settings, { type: 'open', link: 'contact' })).toBe(settings);
  });
});

describe('key window flow', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const rewarded: WorldDef = {
    ...TEST_WORLD,
    levels: [{ ...first, reward: { kind: 'skin', id: 'cap', when: 'complete' } }, ...rest],
  };
  const run = (state: MenuState, event: MenuEvent, progress: Progress = fresh): MenuState =>
    reduceMenu(state, event, [rewarded], progress, YEAR);
  const look: MenuState = { screen: 'look', tab: 'top', page: 0 };
  const open: MenuState = { screen: 'look', tab: 'top', page: 0, unlocking: 'cap' };

  it('opens on a locked thing, keeping the tab, and closes with Back without leaving the screen', () => {
    expect(run(look, { type: 'locked', id: 'cap' })).toEqual(open);
    expect(run(open, { type: 'back' })).toEqual(look);
    expect(handlesBack(open)).toBe(true);
    expect(run(run(open, { type: 'back' }), { type: 'back' })).toBe(HOME);
  });

  it.each([
    ['an owned thing', 'cap', { ...fresh, rewards: ['skin:cap'] }],
    ['a hidden thing', 'pompom-hat', fresh],
    ['an unknown thing', 'nope', fresh],
  ])('does not open for %s', (_name, id, progress) => {
    expect(run(look, { type: 'locked', id }, progress)).toBe(look);
  });

  it('does not open away from the Look screen', () => {
    expect(run(worldMap, { type: 'locked', id: 'cap' })).toBe(worldMap);
  });

  it('blocks wearing, tabs and a second window while it is open', () => {
    expect(run(open, { type: 'lookTab', tab: 'hair' })).toBe(open);
    expect(run(open, { type: 'locked', id: 'cap' })).toBe(open);
    expect(effectOf(open, { type: 'wear', id: 'cap' })).toBeUndefined();
    expect(effectOf(open, { type: 'wearColour', colour: 'red' })).toBeUndefined();
  });

  it('ignores settings, reset and home events while the window is open', () => {
    for (const event of [{ type: 'settings' }, { type: 'askReset' }, { type: 'reset' }, { type: 'look' }] as const) {
      expect(run(open, event)).toBe(open);
      expect(effectOf(open, event)).toBeUndefined();
    }
  });

  it('closes on using a key, which only the navigator carries out, and a second use does nothing', () => {
    expect(effectOf(open, { type: 'useKey' })).toBe('useKey');
    const closed = run(open, { type: 'useKey' });
    expect(closed).toEqual(look);
    expect(effectOf(closed, { type: 'useKey' })).toBeUndefined();
    expect(run(closed, { type: 'useKey' })).toBe(closed);
  });
});

describe('keys screen flow', () => {
  const [first, ...rest] = TEST_WORLD.levels;
  if (!first) throw new Error('no level');
  const rewarded: WorldDef = {
    ...TEST_WORLD,
    levels: [{ ...first, reward: { kind: 'skin', id: 'cap', when: 'complete' } }, ...rest],
  };
  // one thing is left to unlock, so a pack of one is on offer and a pack of three is not
  const step = (state: MenuState, event: MenuEvent, progress: Progress = fresh): MenuState =>
    reduceMenu(state, event, [rewarded], progress, YEAR);
  const adults: MenuState = { screen: 'adults' };
  const settings: MenuState = { screen: 'settings', confirmingReset: false };
  const loading: MenuState = { screen: 'keys', prices: { status: 'loading' }, busy: false };
  const ready: MenuState = {
    screen: 'keys',
    prices: { status: 'ready', prices: { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' } },
    busy: false,
  };
  const busy: MenuState = { ...ready, busy: true };
  const everyEvent: MenuEvent[] = [
    { type: 'keys' },
    { type: 'retryPrices' },
    { type: 'restore' },
    { type: 'buy', packId: 'keys_1' },
  ];

  it('opens only from the grown-ups area, with the prices still loading', () => {
    expect(step(adults, { type: 'keys' })).toEqual(loading);
    for (const state of [
      HOME,
      worldMap,
      select,
      settings,
      { screen: 'gate', digits: '' } as MenuState,
      { screen: 'about' } as MenuState,
    ])
      expect(step(state, { type: 'keys' })).toBe(state);
  });

  it('goes back to the area, then to the settings, with the arrow and the hardware key alike', () => {
    expect(step(ready, { type: 'back' })).toEqual(adults);
    expect(step(step(ready, { type: 'back' }), { type: 'back' })).toEqual(settings);
    expect(handlesBack(ready)).toBe(true);
    expect(handlesBack(loading)).toBe(true);
  });

  it('buys, restores and retries nowhere else', () => {
    for (const state of [HOME, adults, settings, { screen: 'look', tab: 'head', page: 0 } as MenuState])
      for (const event of everyEvent.slice(1)) expect(step(state, event)).toBe(state);
  });

  it('does not switch the language or reset from the keys screen', () => {
    for (const state of [loading, ready, busy]) {
      expect(step(state, { type: 'language', locale: 'en' })).toBe(state);
      expect(step(state, { type: 'askReset' })).toBe(state);
      expect(effectOf(state, { type: 'language', locale: 'en' })).toBeUndefined();
    }
  });

  it('starts a purchase only for an offered pack with a price, and only one at a time', () => {
    expect(step(ready, { type: 'buy', packId: 'keys_1' })).toEqual({ ...ready, busy: true });
    expect(step(busy, { type: 'buy', packId: 'keys_3' })).toBe(busy);
    expect(step(busy, { type: 'restore' })).toBe(busy);
    expect(step(loading, { type: 'buy', packId: 'keys_1' })).toBe(loading);
    expect(step(ready, { type: 'buy', packId: 'keys_99' })).toBe(ready);
    expect(step(ready, { type: 'buy', packId: 'toString' })).toBe(ready);
  });

  it('does not sell a pack that is owned or blocked, and one without a price', () => {
    const owned = { ...fresh, packs: ['keys_1'] };
    expect(step(ready, { type: 'buy', packId: 'keys_1' }, owned)).toBe(ready);
    const noPrice: MenuState = { ...ready, prices: { status: 'ready', prices: { keys_3: '9,99 zł' } } };
    expect(step(noPrice, { type: 'buy', packId: 'keys_1' })).toBe(noPrice);
  });

  it('keeps the prices when a purchase or a restore ends and shows what it has to say', () => {
    expect(step(busy, { type: 'bought', outcome: { status: 'pending' } })).toEqual({
      ...ready,
      message: 'keys.pending',
    });
    expect(step(busy, { type: 'bought', outcome: { status: 'cancelled' } })).toEqual(ready);
    expect(step(busy, { type: 'restored', outcome: { status: 'synced', packs: [] } })).toEqual({
      ...ready,
      message: 'keys.notFound',
    });
    expect(step(busy, { type: 'restored', outcome: { status: 'unavailable' } })).toEqual({
      ...ready,
      message: 'keys.offline',
    });
  });

  it('clears the old message when the next purchase starts', () => {
    const said: MenuState = { ...ready, message: 'keys.failed' };
    expect(step(said, { type: 'restore' })).toEqual({ ...ready, busy: true });
  });

  it('takes the prices that arrive, and asks again only after they were unavailable', () => {
    expect(step(loading, { type: 'pricesLoaded', outcome: { status: 'priced', prices: { keys_1: '$4.99' } } })).toEqual(
      {
        screen: 'keys',
        busy: false,
        prices: { status: 'ready', prices: { keys_1: '$4.99' } },
      },
    );
    const off = step(loading, { type: 'pricesLoaded', outcome: { status: 'unavailable' } });
    expect(off).toEqual({ ...loading, prices: { status: 'unavailable' } });
    expect(step(off, { type: 'retryPrices' })).toEqual(loading);
    expect(step(ready, { type: 'retryPrices' })).toBe(ready);
    expect(step({ ...off, busy: true } as MenuState, { type: 'retryPrices' })).toEqual({ ...off, busy: true });
  });

  it('ignores a result that arrives after the player left the screen', () => {
    for (const event of [
      { type: 'pricesLoaded', outcome: { status: 'unavailable' } },
      { type: 'bought', outcome: { status: 'pending' } },
      { type: 'restored', outcome: { status: 'unavailable' } },
    ] as const)
      expect(step(adults, event)).toBe(adults);
  });

  it('asks for work exactly when a step begins it', () => {
    const effect = (before: MenuState, event: MenuEvent, progress: Progress = fresh): ReturnType<typeof shopEffect> =>
      shopEffect(before, step(before, event, progress), event);
    expect(effect(adults, { type: 'keys' })).toBe('prices');
    expect(effect(ready, { type: 'buy', packId: 'keys_1' })).toBe('buy');
    expect(effect(ready, { type: 'restore' })).toBe('restore');
    expect(effect(busy, { type: 'restore' })).toBeUndefined();
    expect(effect(busy, { type: 'buy', packId: 'keys_1' })).toBeUndefined();
    expect(effect(ready, { type: 'buy', packId: 'keys_99' })).toBeUndefined();
    const off = step(loading, { type: 'pricesLoaded', outcome: { status: 'unavailable' } });
    expect(effect(off, { type: 'retryPrices' })).toBe('prices');
    expect(effect(ready, { type: 'retryPrices' })).toBeUndefined();
    expect(effect(settings, { type: 'keys' })).toBeUndefined();
  });
});

describe('world map pages', () => {
  const many: readonly WorldDef[] = Array.from({ length: 7 }, (_, i) => ({
    ...TEST_WORLD,
    id: `m${String(i + 1)}`,
    order: i + 1,
    unlock: { minStars: i < 5 ? 0 : 99 },
  }));
  const at = (page: number): MenuState => ({ screen: 'worldMap', page });
  const go = (state: MenuState, event: MenuEvent, lastWorldId?: string, teaser = true): MenuState =>
    reduceMenu(state, event, many, freshProgress(), 2026, { teaser, lastWorldId });

  it('opens on the page of the furthest unlocked world when nothing was played', () => {
    expect(go(HOME, { type: 'play' })).toEqual(at(1));
  });

  it('does not count the new-world card as the furthest world', () => {
    const three = many.slice(0, 3);
    expect(reduceMenu(HOME, { type: 'play' }, three, freshProgress(), 2026, { teaser: true })).toEqual(at(0));
  });

  it('opens on the page of the last played world', () => {
    expect(go(HOME, { type: 'play' }, 'm2')).toEqual(at(0));
  });

  it('ignores a remembered world that is locked', () => {
    expect(go(HOME, { type: 'play' }, 'm7')).toEqual(at(1));
  });

  it('turns the page, clamped to the real number of cards', () => {
    expect(go(at(0), { type: 'mapPage', page: 1 })).toEqual(at(1));
    expect(go(at(0), { type: 'mapPage', page: 9 })).toEqual(at(2));
    expect(go(at(1), { type: 'mapPage', page: -1 })).toEqual(at(0));
  });

  it('counts the new-world card as one that can open a page of its own', () => {
    const six = many.slice(0, 6);
    const turn = (teaser: boolean): MenuState =>
      reduceMenu(at(1), { type: 'mapPage', page: 2 }, six, freshProgress(), 2026, { teaser });
    expect(turn(true)).toEqual(at(2));
    expect(turn(false)).toEqual(at(1));
  });

  it('keeps the state when the page does not change, and ignores a page turn elsewhere', () => {
    const first = at(0);
    expect(go(first, { type: 'mapPage', page: -1 })).toBe(first);
    expect(go(HOME, { type: 'mapPage', page: 1 })).toBe(HOME);
  });

  it('comes back from the level select to the page of that world, whatever was played', () => {
    expect(go({ screen: 'levelSelect', worldId: 'm4' }, { type: 'back' }, 'm1')).toEqual(at(1));
  });

  it('shows the page of the world left behind when the next one is locked', () => {
    const last: MenuState = { screen: 'level', ref: { worldId: 'm5', levelIndex: 0 } };
    expect(go(last, { type: 'nextWorld' }, 'm1')).toEqual(at(1));
  });

  it('goes home with Back from any page', () => {
    expect(go(at(2), { type: 'back' })).toEqual(HOME);
  });
});

describe('look screen pages', () => {
  const catalogue = syntheticCatalogue({ head: 13, top: 7, hair: 11 });
  const wearing = (look: Record<string, string>): Progress => ({ ...fresh, look });
  const run = (state: MenuState, event: MenuEvent, progress: Progress = fresh): MenuState =>
    reduceMenu(state, event, worlds, progress, 2026, { catalogue });
  const at = (tab: 'head' | 'top' | 'hair', page: number, unlocking?: string): MenuState => ({
    screen: 'look',
    tab,
    page,
    ...(unlocking !== undefined && { unlocking }),
  });

  it('opens on the page of what the rider wears in the head tab', () => {
    expect(run(HOME, { type: 'look' }, wearing({ head: 'head-13' }))).toEqual(at('head', 2));
    expect(run(HOME, { type: 'look' })).toEqual(at('head', 0));
  });

  it('opens each tab on the page of what is worn in it, the hairstyle for hair', () => {
    const progress = wearing({ head: 'head-13', top: 'top-7', hair: 'hair-6' });
    expect(run(at('head', 0), { type: 'lookTab', tab: 'top' }, progress)).toEqual(at('top', 1));
    expect(run(at('top', 1), { type: 'lookTab', tab: 'hair' }, progress)).toEqual(at('hair', 1));
    expect(run(at('hair', 1), { type: 'lookTab', tab: 'head' }, progress)).toEqual(at('head', 2));
  });

  it('turns to a page that exists and keeps the state for the one it is on', () => {
    expect(run(at('head', 0), { type: 'lookPage', page: 1 })).toEqual(at('head', 1));
    const here = at('head', 1);
    expect(run(here, { type: 'lookPage', page: 1 })).toBe(here);
  });

  it('keeps a page among those there are', () => {
    expect(run(at('head', 0), { type: 'lookPage', page: 9 })).toEqual(at('head', 2));
    expect(run(at('top', 1), { type: 'lookPage', page: -4 })).toEqual(at('top', 0));
    expect(run(at('top', 0), { type: 'lookPage', page: 3 })).toEqual(at('top', 1));
  });

  it('pulls a page that no longer exists back to the last one when the page is turned', () => {
    expect(run(at('top', 5), { type: 'lookPage', page: 5 })).toEqual(at('top', 1));
    expect(run(at('hair', 4), { type: 'lookPage', page: 4 })).toEqual(at('hair', 2));
  });

  it('keeps one page for exactly as many things as a page holds, and opens a second for one more', () => {
    const exact = syntheticCatalogue({ head: 6, top: 7 });
    const go = (state: MenuState, page: number): MenuState =>
      reduceMenu(state, { type: 'lookPage', page }, worlds, fresh, 2026, { catalogue: exact });
    expect(go(at('head', 0), 1)).toEqual(at('head', 0));
    expect(go(at('top', 0), 1)).toEqual(at('top', 1));
    expect(go(at('top', 0), 2)).toEqual(at('top', 1));
  });

  it('ignores a page turn away from the look screen and under the key window', () => {
    expect(run(worldMap, { type: 'lookPage', page: 1 })).toBe(worldMap);
    const open = at('head', 1, 'head-8');
    expect(run(open, { type: 'lookPage', page: 0 })).toBe(open);
  });

  it('stays on its page when something is worn, the key window opens, a key is used or the window closes', () => {
    const [first, ...rest] = TEST_WORLD.levels;
    if (!first) throw new Error('no level');
    const gives = { ...first, reward: { kind: 'skin' as const, id: 'head-14', when: 'complete' as const } };
    const rewarded: WorldDef = { ...TEST_WORLD, levels: [gives, ...rest] };
    const gated = {
      ...catalogue,
      skins: [...catalogue.skins, { id: 'head-14', slot: 'head' as const, key: true, name: { pl: 'x', en: 'x' } }],
    };
    const go = (state: MenuState, event: MenuEvent): MenuState =>
      reduceMenu(state, event, [rewarded], fresh, 2026, { catalogue: gated });
    const state = at('head', 2);
    expect(go(state, { type: 'wear', id: 'head-13' })).toBe(state);
    expect(go(state, { type: 'wearColour', colour: 'red' })).toBe(state);
    const asking = go(state, { type: 'locked', id: 'head-14' });
    expect(asking).toEqual(at('head', 2, 'head-14'));
    expect(go(asking, { type: 'back' })).toEqual(at('head', 2));
    expect(go(asking, { type: 'useKey' })).toEqual(at('head', 2));
  });
});

describe('opening a world from a result', () => {
  const third: WorldDef = { ...world2, id: 'w3', order: 3 };
  const three = [TEST_WORLD, world2, third];
  const level: MenuState = { screen: 'level', ref: { worldId: 'tw', levelIndex: 0 } };
  const open = (state: MenuState, worldId: string, progress: Progress = withStars({ t1: 2 })): MenuState =>
    reduceMenu(state, { type: 'openWorld', worldId }, three, progress, YEAR);

  it('opens the level select of that world, not of the one after the level', () => {
    expect(open(level, 'w3')).toEqual({ screen: 'levelSelect', worldId: 'w3' });
  });

  it('stays in the level for a locked or unknown world', () => {
    expect(open(level, 'w3', fresh)).toBe(level);
    expect(open(level, 'nope')).toBe(level);
  });

  it('is accepted from a level only', () => {
    for (const state of [HOME, worldMap, select]) expect(open(state, 'w3')).toBe(state);
  });
});
