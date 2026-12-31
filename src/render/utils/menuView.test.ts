import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../locale';
import { freshProgress, type Progress, type WorldDef } from '../../core';
import { STRINGS } from '../strings';
import { PALETTE, TEXT_SIZE, UI } from '../theme';
import { TEST_WORLD } from '../testFixtures';
import { TEASER } from '../../content/teaser';
import { HOME } from './menuFlow';
import { giftExtent, STAR_TEXT_GAP } from '../ui/items';
import type { IconSpec, MenuItem } from '../ui/types';
import { GIFT, giftSize, hitItem, layerTexts, menuView, tapEvent } from './menuView';

const screen = { width: 640, height: 360 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const world2: WorldDef = {
  ...TEST_WORLD,
  id: 'w2',
  order: 2,
  name: 'Drugi',
  levels: TEST_WORLD.levels.map((level) => ({ ...level, id: `w2-${level.id}` })),
  unlock: { minStars: 5 },
};
const worlds = [TEST_WORLD, world2];
const progressOf = (stars: Record<string, 0 | 1 | 2 | 3>): Progress => ({
  ...freshProgress(),
  levels: Object.fromEntries(Object.entries(stars).map(([id, s]) => [id, { stars: s, bestScore: 0, attempts: 1 }])),
});

const items = (state: Parameters<typeof menuView>[0], progress = freshProgress(), list = worlds): MenuItem[] => [
  ...menuView(state, list, progress, screen, safe, TEASER).base.items,
];
const byId = (list: readonly MenuItem[], id: string): MenuItem => {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`no ${id} item`);
  return found;
};

afterEach(() => {
  setLocale('pl');
});

describe('home view', () => {
  it('has the Play button, the Look button and the gear, and no button that leads to an empty screen', () => {
    const view = menuView(HOME, worlds, freshProgress(), screen, safe);
    expect(view.base.items.map((i) => i.id)).toEqual(['play', 'look', 'settings']);
    expect(byId(view.base.items, 'settings').event).toEqual({ type: 'settings' });
    expect(byId(view.base.items, 'play').texts[0]?.text).toBe(STRINGS.play);
  });
});

describe('hit test', () => {
  it('finds the item under the point and nothing outside any item', () => {
    const view = menuView(HOME, worlds, freshProgress(), screen, safe);
    const play = byId(view.base.items, 'play');
    expect(hitItem(view, { x: play.rect.x + 1, y: play.rect.y + 1 })?.id).toBe('play');
    expect(hitItem(view, { x: play.rect.x + play.rect.width, y: play.rect.y })).toBeUndefined();
    expect(hitItem(view, { x: -1, y: -1 })).toBeUndefined();
  });
});

describe('world map view', () => {
  it('lists the worlds in order, then one greyed soon card without an event', () => {
    const list = items({ screen: 'worldMap', page: 0 });
    expect(list.map((i) => i.id)).toEqual(['back', 'title', 'total', 'world:tw', 'world:w2', 'soon']);
    const soon = byId(list, 'soon');
    expect(soon.event).toBeUndefined();
    expect(soon.look).toBe('soon');
    expect(soon.texts.map((t) => t.text)).toEqual(['?', 'Nowy świat', 'Wkrótce']);
    expect(soon.icons).toEqual([]);
    expect(soon.bar).toBeUndefined();
    expect(soon.preview).toBeUndefined();
    expect(soon.stars).toBeUndefined();
    expect(list.filter((i) => i.look === 'soon')).toHaveLength(1);
  });

  it('shows the missing stars on a locked world, counting every earlier world', () => {
    const locked = byId(items({ screen: 'worldMap', page: 0 }, progressOf({ t1: 2, t2: 1 })), 'world:w2');
    expect(locked.look).toBe('locked');
    expect(locked.missing).toBe(2);
    expect(locked.texts.map((t) => t.text)).toContain(STRINGS.starCount(3, 5));
    expect(locked.bar?.fraction).toBeCloseTo(0.6);
    expect(locked.icons.map((i) => i.kind)).toEqual(['lock', 'star']);
    const star = locked.icons.find((i) => i.kind === 'star')?.at;
    const count = locked.texts.find((t) => t.text === STRINGS.starCount(3, 5));
    expect(star?.y).toBe(count?.at.y);
    expect(star?.x).toBeLessThan(count?.at.x ?? 0);
  });

  it('keeps the tap event of a locked world, so the card reacts to a press', () => {
    const locked = byId(items({ screen: 'worldMap', page: 0 }), 'world:w2');
    expect(locked.look).toBe('locked');
    expect(locked.event).toEqual({ type: 'world', worldId: 'w2' });
  });

  it('shows the collected stars of an unlocked world and opens it on tap', () => {
    const card = byId(items({ screen: 'worldMap', page: 0 }, progressOf({ t1: 3, t2: 2 })), 'world:tw');
    expect(card.look).toBe('card');
    expect(card.stars).toBe(5);
    expect(card.texts.map((t) => t.text)).toContain(STRINGS.starCount(5, 9));
    expect(card.event).toEqual({ type: 'world', worldId: 'tw' });
    expect(card.bar?.fraction).toBeCloseTo(5 / 9);
  });

  it('unlocks the next world once the threshold is reached', () => {
    expect(byId(items({ screen: 'worldMap', page: 0 }, progressOf({ t1: 3, t2: 2 })), 'world:w2').look).toBe('card');
  });

  it('shows the stars of all worlds as one number in the header', () => {
    const view = menuView({ screen: 'worldMap', page: 0 }, worlds, progressOf({ t1: 3 }), screen, safe);
    expect(layerTexts(view.base).map((t) => t.text)).toContain('3');
  });

  it('moves the texts of the pressed item down 4 dp and no other text', () => {
    const { base } = menuView({ screen: 'worldMap', page: 0 }, worlds, freshProgress(), screen, safe);
    const target = base.items.find((item) => item.event !== undefined && item.texts.length > 0);
    if (!target) throw new Error('no tappable item with text');
    const plain = layerTexts(base);
    const pushed = layerTexts(base, target.id);
    const moved = pushed.flatMap((spec, i) =>
      (plain[i]?.at.y ?? 0) !== spec.at.y ? [spec.at.y - (plain[i]?.at.y ?? 0)] : [],
    );
    expect(moved).toEqual(target.texts.map(() => 4));
    expect(target.rect).toEqual(hitItem({ base }, { x: target.rect.x + 1, y: target.rect.y + 1 })?.rect);
  });

  it('leaves the texts of a pressed switch row where they are', () => {
    const { base } = menuView(
      { screen: 'settings', confirmingReset: false },
      worlds,
      freshProgress(),
      screen,
      safe,
      false,
      undefined,
      undefined,
      { sound: true, vibration: true },
    );
    for (const id of ['sound', 'vibration']) expect(layerTexts(base, id)).toEqual(layerTexts(base));
    expect(layerTexts(base, 'about')).not.toEqual(layerTexts(base));
  });

  it('shows only the soon card when no world exists yet', () => {
    expect(items({ screen: 'worldMap', page: 0 }, freshProgress(), []).map((i) => i.id)).toEqual([
      'back',
      'title',
      'total',
      'soon',
    ]);
  });

  it('names the new world card in English without naming a world', () => {
    setLocale('en');
    expect(byId(items({ screen: 'worldMap', page: 0 }), 'soon').texts.map((t) => t.text)).toEqual([
      '?',
      'New World',
      'Coming soon',
    ]);
  });

  it('does not react to a tap on the soon card', () => {
    const view = menuView({ screen: 'worldMap', page: 0 }, worlds, freshProgress(), screen, safe, TEASER);
    const soon = byId([...view.base.items], 'soon');
    expect(tapEvent(view, { x: soon.rect.x + 1, y: soon.rect.y + 1 })).toBeUndefined();
  });

  it('shows no teaser when there is no world coming', () => {
    const view = menuView({ screen: 'worldMap', page: 0 }, worlds, freshProgress(), screen, safe);
    expect(view.base.items.some((i) => i.look === 'soon')).toBe(false);
  });
});

describe('level select view', () => {
  const select = { screen: 'levelSelect', worldId: 'tw' } as const;

  it('shows a cell per level with its number and stars, no name', () => {
    const list = items(select, progressOf({ t1: 2 }));
    const cell = byId(list, 'level:0');
    expect(cell.texts.map((t) => t.text)).toEqual(['1']);
    expect(cell.stars).toBe(2);
    expect(cell.icons.map((i) => (i.kind === 'star' ? i.filled : i.kind))).toEqual([true, true, false]);
  });

  it('locks a level until the one before has a star, without a tap event while locked', () => {
    const fresh = byId(items(select), 'level:1');
    expect(fresh.look).toBe('locked');
    expect(fresh.event).toBeUndefined();
    expect(fresh.icons.map((i) => i.kind)).toEqual(['lock']);
    expect(byId(items(select, progressOf({ t1: 1 })), 'level:1').look).toBe('selected');
  });

  it('names the world and its star count in the header', () => {
    const view = menuView(select, worlds, progressOf({ t1: 1 }), screen, safe);
    const texts = layerTexts(view.base).map((t) => t.text);
    expect(texts).toContain(TEST_WORLD.name);
    expect(texts).toContain(STRINGS.starCount(1, 9));
  });

  it('starts a level on tap only through its event, which the flow checks', () => {
    const cell = byId(items(select), 'level:0');
    const view = menuView(select, worlds, freshProgress(), screen, safe);
    expect(tapEvent(view, { x: cell.rect.x + 2, y: cell.rect.y + 2 })).toEqual({ type: 'level', index: 0 });
  });

  it('shows nothing for a world that is still locked', () => {
    expect(items({ screen: 'levelSelect', worldId: 'w2' })).toEqual([]);
  });
});

describe('English menu', () => {
  it('words the home screen, the world map and the level header in English', () => {
    setLocale('en');
    const texts = (state: Parameters<typeof menuView>[0]): string[] =>
      layerTexts(menuView(state, worlds, freshProgress(), screen, safe).base).map((t) => t.text);
    expect(texts(HOME)).toEqual(expect.arrayContaining(['Play']));
    expect(texts({ screen: 'worldMap', page: 0 })).toEqual(expect.arrayContaining(['Worlds']));
    expect(texts({ screen: 'levelSelect', worldId: 'tw' })).toContain(TEST_WORLD.name);
    expect(texts({ screen: 'worldMap', page: 0 })).toContain('Park');
  });
});

const [TEST_LEVEL] = TEST_WORLD.levels;
if (!TEST_LEVEL) throw new Error('no test level');

describe('level select look', () => {
  const ten: WorldDef = {
    ...TEST_WORLD,
    levels: Array.from({ length: 10 }, (_, i) => ({ ...TEST_LEVEL, id: `t${String(i + 1)}` })),
  };
  const played = progressOf({ t1: 3, t2: 3, t3: 2, t4: 1, t5: 2, t6: 1 });
  const cells = (size = { width: 844, height: 390 }): MenuItem[] =>
    menuView({ screen: 'levelSelect', worldId: 'tw' }, [ten], played, size, safe).base.items.filter((i) =>
      i.id.startsWith('level:'),
    );

  it('marks the next level to play green, the played ones white and the rest locked, as in B4-levels', () => {
    expect(cells().map((c) => c.look)).toEqual([
      ...Array.from({ length: 6 }, () => 'card'),
      'selected',
      'locked',
      'locked',
      'locked',
    ]);
  });

  it('gives only the open levels a tap event', () => {
    expect(cells().map((c) => c.event !== undefined)).toEqual([
      ...Array.from({ length: 7 }, () => true),
      false,
      false,
      false,
    ]);
  });

  it('draws three outlined stars on every open level, white on the next one, and a padlock on a locked one', () => {
    const [, , third, , , , next, locked] = cells();
    expect(third?.icons.map((i) => (i.kind === 'star' ? i.filled : i.kind))).toEqual([true, true, false]);
    expect(next?.icons.map((i) => (i.kind === 'star' ? i.filled : i.kind))).toEqual([false, false, false]);
    expect(locked?.icons.map((i) => i.kind)).toEqual(['lock']);
  });

  it('writes the numbers 42 px tall at the mockup size and smaller in smaller cells', () => {
    expect(cells()[0]?.texts[0]?.size).toBe(42);
    const small = cells({ width: 568, height: 320 })[0]?.texts[0]?.size ?? 0;
    expect(small).toBeLessThan(42);
    expect(small).toBeGreaterThanOrEqual(TEXT_SIZE.body);
  });

  it('colours the numbers: ink on a played level, dark on the green one, grey when locked', () => {
    const colours = cells().map((c) => c.texts[0]?.colour);
    expect([colours[0], colours[6], colours[7]]).toEqual([PALETTE.ink, PALETTE.goIcon, PALETTE.muted]);
  });
});

describe('world card look', () => {
  const map = (size: { width: number; height: number }, progress = freshProgress()): readonly MenuItem[] =>
    menuView({ screen: 'worldMap', page: 0 }, worlds, progress, size, safe, TEASER).base.items;

  // the star's mitred tip and its drop shade reach about 3 dp below its radius
  const STAR_BELOW = 3;
  const BAR_CLEARANCE = 4;
  describe.each(['pl', 'en'] as const)('in %s', (locale) => {
    it.each([
      { size: { width: 568, height: 320 }, insets: safe },
      { size: { width: 568, height: 320 }, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
      { size: { width: 640, height: 360 }, insets: safe },
      { size: { width: 844, height: 390 }, insets: safe },
    ])('keeps the star counter clear above the progress bar on $size.width dp', ({ size, insets }) => {
      setLocale(locale);
      const cards = menuView(
        { screen: 'worldMap', page: 0 },
        worlds,
        freshProgress(),
        size,
        insets,
        TEASER,
      ).base.items.filter((i) => i.id.startsWith('world:'));
      expect(cards).toHaveLength(2);
      for (const card of cards) {
        const star = card.icons.find((icon) => icon.kind === 'star');
        const count = card.texts.at(-1);
        const bar = card.bar?.rect;
        if (!star || !count || !bar) throw new Error(`expected a counter and a bar on ${card.id}`);
        expect(star.at.y + star.radius + STAR_BELOW + BAR_CLEARANCE).toBeLessThanOrEqual(bar.y);
        expect(count.box.y + count.box.height).toBeLessThanOrEqual(bar.y);
      }
    });
  });

  it.each([
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
  ])('keeps the counters on the cards and in the header 6 dp clear of their stars on $width dp', (size) => {
    const view = menuView({ screen: 'worldMap', page: 0 }, worlds, freshProgress(), size, safe, TEASER);
    const counted = [...view.base.items].filter((i) => i.id.startsWith('world:') || i.id === 'total');
    expect(counted.length).toBeGreaterThan(1);
    for (const item of counted) {
      const star = item.icons.find((icon) => icon.kind === 'star');
      const count = item.texts.at(-1);
      if (!star || !count) throw new Error(`expected a star counter on ${item.id}`);
      expect(STAR_TEXT_GAP).toBeGreaterThanOrEqual(6);
      expect(count.at.x - (star.at.x + star.radius)).toBeGreaterThanOrEqual(STAR_TEXT_GAP);
    }
  });

  it('writes the name in 20 px and the star counter in 15 px, as in B4-map', () => {
    const card = byId(map({ width: 844, height: 390 }), 'world:tw');
    expect(card.texts.map((t) => t.size)).toEqual([20, 15]);
    const [name, count] = card.texts;
    expect(name?.at.y).toBe(count?.at.y);
  });

  it('stacks the counter under the name on a narrower card and shrinks the name only on the narrowest screens', () => {
    const at640 = byId(map({ width: 640, height: 360 }), 'world:tw');
    expect(at640.texts.map((t) => t.size)).toEqual([20, 15]);
    expect(at640.texts[1]?.at.y).toBeGreaterThan(at640.texts[0]?.at.y ?? 0);
    const narrow = menuView(
      { screen: 'worldMap', page: 0 },
      worlds,
      freshProgress(),
      { width: 568, height: 320 },
      {
        top: 0,
        right: 59,
        bottom: 21,
        left: 59,
      },
      TEASER,
    ).base.items;
    expect(byId(narrow, 'world:tw').texts[0]?.size).toBe(15);
  });

  it('shows the slide of every world in its own theme, coloured when open and grey otherwise, with the rider only on an open one', () => {
    const list = map({ width: 844, height: 390 });
    expect(['world:tw', 'world:w2'].map((id) => byId(list, id).preview)).toMatchObject([
      { theme: TEST_WORLD.theme, muted: false, rider: true },
      { theme: world2.theme, muted: true, rider: false },
    ]);
  });

  it('puts the padlock of a locked world on a disc in the middle of its preview', () => {
    const locked = byId(map({ width: 844, height: 390 }), 'world:w2');
    const lock = locked.icons.find((i) => i.kind === 'lock');
    const rect = locked.preview?.rect;
    expect(lock).toMatchObject({ disc: true });
    expect(lock?.at).toEqual({
      x: (rect?.x ?? 0) + (rect?.width ?? 0) / 2,
      y: (rect?.y ?? 0) + (rect?.height ?? 0) / 2,
    });
  });

  it('puts two dots in every gap between the cards and lightens the backdrop', () => {
    const view = menuView(
      { screen: 'worldMap', page: 0 },
      worlds,
      freshProgress(),
      { width: 844, height: 390 },
      safe,
      TEASER,
    );
    expect(view.base.icons.filter((i) => i.kind === 'dot')).toHaveLength(4);
    expect(view.base.wash).toBe(true);
  });
});

describe('menu scenery', () => {
  const park: WorldDef = { ...world2, theme: 'park', unlock: { minStars: 0 } };
  const scenery = (state: Parameters<typeof menuView>[0]): ReturnType<typeof menuView>['scenery'] =>
    menuView(state, [TEST_WORLD, park], freshProgress(), screen, safe).scenery;

  it('shows the showcase slide on home only', () => {
    expect(scenery(HOME)).toEqual({ theme: TEST_WORLD.theme, showcase: true });
    expect(scenery({ screen: 'worldMap', page: 0 })).toEqual({ theme: TEST_WORLD.theme, showcase: false });
  });

  it('paints the level select in the colours of its own world', () => {
    expect(scenery({ screen: 'levelSelect', worldId: 'w2' })).toEqual({ theme: 'park', showcase: false });
  });
});

describe('header', () => {
  it('shows the title and the star count as pills that do not react to taps', () => {
    const list = items({ screen: 'levelSelect', worldId: 'tw' });
    expect(['title', 'total'].map((id) => [byId(list, id).look, byId(list, id).event])).toEqual([
      ['pill', undefined],
      ['pill', undefined],
    ]);
  });
});

describe('gift on a level card', () => {
  const rewarded: WorldDef = {
    ...TEST_WORLD,
    levels: Array.from({ length: 10 }, (_, i) => ({
      ...TEST_LEVEL,
      id: `t${String(i + 1)}`,
      ...(i === 2 && { reward: { kind: 'skin' as const, id: 'cap', when: 'complete' as const } }),
      ...(i === 9 && { reward: { kind: 'skin' as const, id: 'crown', when: 'threeStars' as const } }),
    })),
  };
  const cells = (progress: Progress, size = screen, insets = safe): MenuItem[] =>
    menuView({ screen: 'levelSelect', worldId: 'tw' }, [rewarded], progress, size, insets).base.items.filter((i) =>
      i.id.startsWith('level:'),
    );
  const gifts = (cell: MenuItem | undefined): IconSpec[] => (cell?.icons ?? []).filter((i) => i.kind === 'gift');
  const withGift = (progress: Progress): number[] =>
    cells(progress).flatMap((cell, i) => (gifts(cell).length > 0 ? [i] : []));

  it('shows on the levels whose reward field is set, and nowhere else', () => {
    expect(withGift(freshProgress())).toEqual([2, 9]);
  });

  it('stays on a locked level, which keeps its padlock', () => {
    const [, , third] = cells(freshProgress());
    expect(third?.look).toBe('locked');
    expect(third?.icons.map((i) => i.kind)).toEqual(['lock', 'gift']);
  });

  it('is gone once the reward is earned, and stays on a level played without earning it', () => {
    const earned: Progress = { ...progressOf({ t1: 3, t2: 3, t3: 1 }), rewards: ['skin:cap'] };
    expect(withGift(earned)).toEqual([9]);
    const trophyPending = progressOf({ t1: 3, t2: 3, t3: 3, t10: 2 });
    expect(withGift(trophyPending)).toEqual([2, 9]);
  });

  it('gets a small star beside the gift on a trophy for three stars only', () => {
    const list = cells(freshProgress());
    const stars = (cell: MenuItem | undefined): IconSpec[] =>
      (cell?.icons ?? []).filter(
        (i) => i.kind === 'star' && i.filled && i.at.y < (cell?.rect.y ?? 0) + (cell?.rect.height ?? 0) / 2,
      );
    expect(stars(list[2])).toHaveLength(0);
    const [star] = stars(list[9]);
    const [gift] = gifts(list[9]);
    if (star?.kind !== 'star' || gift?.kind !== 'gift') throw new Error('expected a star and a gift');
    expect(star.at.x).toBeLessThan(gift.at.x);
    expect(star.at.y).toBe(gift.at.y);
    expect(star.radius).toBeLessThan(gift.size / 2);
  });

  it('keeps its old size at 568 dp and grows to 26-28 dp on wide screens', () => {
    const sizeAt = (size: { width: number; height: number }): number => {
      const [gift] = gifts(cells(freshProgress(), size)[2]);
      if (gift?.kind !== 'gift') throw new Error('expected a gift');
      return gift.size;
    };
    expect(sizeAt({ width: 568, height: 320 })).toBeCloseTo(12.75, 5);
    expect(sizeAt({ width: 640, height: 360 })).toBeGreaterThan(18);
    for (const size of [
      { width: 844, height: 390 },
      { width: 891, height: 411 },
    ]) {
      expect(sizeAt(size)).toBeGreaterThanOrEqual(26);
      expect(sizeAt(size)).toBeLessThanOrEqual(28);
    }
    expect(giftSize(1000)).toBe(GIFT.max);
  });

  it.each([
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
    { width: 891, height: 411 },
  ])('hangs the padlock clear of the number and inside the card on $width dp', (size) => {
    const locked = cells(freshProgress(), size).filter((c) => c.look === 'locked');
    expect(locked.length).toBeGreaterThan(1);
    const { height, shackle, corner, stroke } = UI.lock;
    for (const cell of locked) {
      const number = cell.texts[0];
      const lock = cell.icons.find((i) => i.kind === 'lock');
      if (!number || lock?.kind !== 'lock') throw new Error('expected a number and a padlock');
      const scale = lock.scale ?? 1;
      const lockTop = lock.at.y - (height / 2 + shackle + stroke / 2) * scale;
      const lockBottom = lock.at.y + (height - corner) * scale;
      expect(lockTop - (number.at.y + number.size / 2)).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(lockBottom).toBeLessThanOrEqual(cell.rect.y + cell.rect.height);
    }
  });

  it('puts the number at the same height on every card', () => {
    const offsets = cells(progressOf({ t1: 3 })).map((c) => (c.texts[0]?.at.y ?? 0) - c.rect.y);
    expect(new Set(offsets.map((o) => o.toFixed(6))).size).toBe(1);
  });

  describe.each(['pl', 'en'] as const)('in %s', (locale) => {
    // measured in Chromium, as shares of the font size: a digit's ink width and its reach above and below the centre
    const opened = progressOf(
      Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`t${String(i + 1)}`, 1 as const])),
    );
    const DIGIT = { width: 0.62, above: 0.34, below: 0.4 };
    const INK_PAD = 3;
    it.each([
      { size: { width: 568, height: 320 }, insets: safe },
      { size: { width: 568, height: 320 }, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
      { size: { width: 640, height: 360 }, insets: safe },
      { size: { width: 844, height: 390 }, insets: safe },
      { size: { width: 891, height: 411 }, insets: safe },
    ])(
      'keeps the gift, its star, the two-digit number and the star row apart on $size.width dp',
      ({ size, insets }) => {
        setLocale(locale);
        const cell = cells(opened, size, insets)[9];
        if (!cell) throw new Error('expected the tenth level');
        const number = cell.texts[0];
        if (number?.text !== '10') throw new Error('expected the number 10');
        const numberBox = {
          left: number.at.x - (DIGIT.width * number.size * 2) / 2,
          right: number.at.x + (DIGIT.width * number.size * 2) / 2,
          top: number.at.y - DIGIT.above * number.size,
          bottom: number.at.y + DIGIT.below * number.size,
        };
        const [giftStar, ...rowStars] = cell.icons.filter((i) => i.kind === 'star').sort((a, b) => a.at.y - b.at.y);
        const [gift] = gifts(cell);
        if (giftStar?.kind !== 'star' || gift?.kind !== 'gift') throw new Error('expected a gift and its star');
        const shapes = [
          {
            left: gift.at.x - giftExtent(gift.size).side,
            right: gift.at.x + giftExtent(gift.size).side,
            top: gift.at.y - giftExtent(gift.size).above,
            bottom: gift.at.y + gift.size / 2 + 1,
          },
          {
            left: giftStar.at.x - giftStar.radius - INK_PAD,
            right: giftStar.at.x + giftStar.radius + INK_PAD,
            top: giftStar.at.y - giftStar.radius - INK_PAD,
            bottom: giftStar.at.y + giftStar.radius + INK_PAD,
          },
        ];
        const { x, y, width, height } = cell.rect;
        expect(rowStars).toHaveLength(3);
        const rowTop = Math.min(...rowStars.map((s) => s.at.y - s.radius - INK_PAD));
        for (const shape of shapes) {
          expect(shape.left).toBeGreaterThanOrEqual(x);
          expect(shape.right).toBeLessThanOrEqual(x + width);
          expect(shape.top).toBeGreaterThanOrEqual(y);
          expect(shape.bottom).toBeLessThanOrEqual(numberBox.top);
          expect(shape.bottom).toBeLessThanOrEqual(rowTop);
        }
        expect(Math.max(...shapes.map((s) => s.right))).toBeLessThanOrEqual(x + width);
        expect(height).toBeGreaterThan(0);
      },
    );
  });
});
