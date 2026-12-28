import { describe, expect, it } from 'vitest';
import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import { GAUGE } from './gauge';
import {
  buttonLayout,
  cardLayout,
  barButtonSize,
  BUTTON_SIZE,
  CLEAR_GAP,
  HEADER_GAP,
  confirmLayout,
  goalPills,
  hitButton,
  iconLabel,
  homeLayout,
  hudLayout,
  hudStrips,
  levelSelectLayout,
  MENU_HORIZON_DP,
  MIN_INSET,
  MIN_TARGET,
  PILL_CHAR,
  pillsBounds,
  RIDE_GAP,
  rewardLayout,
  TIGHT_BUTTON_SIZE,
  worldInsets,
  worldMapLayout,
  type Rect,
} from './layout';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const notched = { top: 24, right: 0, bottom: 16, left: 48 };
const screens = [
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 844, height: 390 },
  { width: 863, height: 360 },
  { width: 915, height: 412 },
  { width: 2400, height: 1080 },
  { width: 568, height: 320 },
  { width: 640, height: 360 },
];
const sideNotches = { top: 0, right: 59, bottom: 21, left: 59 };
const navigationRight = { top: 24, right: 48, bottom: 0, left: 0 };
const cases = screens.flatMap((size) =>
  [none, notched, sideNotches, navigationRight].map((safe) => ({ ...size, safe })),
);

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const toolsOf = <T extends { readonly id: string }>(buttons: readonly T[]): T[] =>
  buttons.filter((b) => b.id !== 'ride' && b.id !== 'clear');

// the block the pieces and undo stand in, gaps included
const around = (rects: readonly Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: right - x, height: bottom - y };
};

describe.each(cases)('HUD on a $width x $height screen with insets $safe', ({ width, height, safe }) => {
  const size = { width, height };
  const hud = hudLayout(size, safe);
  const { card, buttons: cardButtons } = cardLayout(size, safe);
  const inSafeArea: Rect = {
    x: Math.max(MIN_INSET, safe.left),
    y: Math.max(MIN_INSET, safe.top),
    width: width - Math.max(MIN_INSET, safe.left) - Math.max(MIN_INSET, safe.right),
    height: height - Math.max(MIN_INSET, safe.top) - Math.max(MIN_INSET, safe.bottom),
  };

  it('offers the four pieces, undo, clear and ride inside the bottom bar', () => {
    expect(hud.barButtons.map((b) => b.id)).toEqual([
      'straight',
      'curve-down',
      'curve-up',
      'bump',
      'undo',
      'clear',
      'ride',
    ]);
    for (const b of hud.barButtons) expect(contains(hud.bottomBar, b)).toBe(true);
    expect(contains(hud.bottomBar, around(toolsOf(hud.barButtons)))).toBe(true);
  });

  it('keeps every target at least 48 dp, apart and inside the safe area', () => {
    for (const buttons of [[...hud.barButtons, hud.back], cardButtons]) {
      buttons.forEach((b, i) => {
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(contains(inSafeArea, b)).toBe(true);
        for (const other of buttons.slice(i + 1)) expect(overlap(b, other)).toBe(false);
      });
    }
  });

  it('makes Ride larger than the equal other buttons and sets it apart at the right', () => {
    const tools = hud.barButtons.filter((b) => b.id !== 'ride');
    const ride = hud.barButtons.find((b) => b.id === 'ride');
    if (!ride) throw new Error('no ride button');
    const toolSize = tools[0]?.width ?? 0;
    expect([BUTTON_SIZE, TIGHT_BUTTON_SIZE]).toContain(toolSize);
    expect(new Set(tools.map((b) => `${String(b.width)}x${String(b.height)}`))).toEqual(
      new Set([`${String(toolSize)}x${String(toolSize)}`]),
    );
    expect([ride.width, ride.height]).toEqual([80, 80]);
    expect(ride.x + ride.width).toBe(inSafeArea.x + inSafeArea.width);
    for (const b of tools) expect(ride.x - (b.x + b.width)).toBeGreaterThanOrEqual(RIDE_GAP);
    expect(overlap(ride, around(toolsOf(hud.barButtons)))).toBe(false);
  });

  it('sets Clear apart at the left, away from the tools and Ride', () => {
    const clear = hud.barButtons.find((b) => b.id === 'clear');
    const ride = hud.barButtons.find((b) => b.id === 'ride');
    if (!clear || !ride) throw new Error('no clear or ride button');
    expect(clear.x).toBe(inSafeArea.x);
    expect(clear.x + clear.width).toBeLessThan(ride.x);
    for (const b of hud.barButtons.filter((t) => t.id !== 'clear' && t.id !== 'ride')) {
      expect(b.x - (clear.x + clear.width)).toBeGreaterThanOrEqual(CLEAR_GAP);
    }
    expect(overlap(clear, around(toolsOf(hud.barButtons)))).toBe(false);
  });

  it('centres the confirmation inside the safe area, the deleting button left of the safe one', () => {
    const { card: modal, buttons, title, body } = confirmLayout(size, safe);
    expect(contains(inSafeArea, modal)).toBe(true);
    expect(buttons.map((b) => b.id)).toEqual(['confirm', 'cancel']);
    const [remove, keep] = buttons;
    if (!remove || !keep) throw new Error('expected two buttons');
    expect(remove.x + remove.width).toBeLessThan(keep.x);
    expect(remove.y).toBe(keep.y);
    for (const b of buttons) {
      expect(contains(modal, b)).toBe(true);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(MIN_TARGET);
    }
    expect(title.y).toBeLessThan(body.y);
    expect(body.y).toBeLessThan(remove.y);
  });

  it('keeps the hint in the top bar and clear of the piece counter', () => {
    expect(contains(hud.topBar, hud.hint)).toBe(true);
    expect(contains(inSafeArea, hud.hint)).toBe(true);
    expect(overlap(hud.count, hud.hint)).toBe(false);
  });

  it('puts the speedometer in the bottom left corner of the safe area', () => {
    expect(hud.gauge).toEqual({
      x: inSafeArea.x,
      y: inSafeArea.y + inSafeArea.height - GAUGE.radius * 2,
      width: GAUGE.radius * 2,
      height: GAUGE.radius * 2,
    });
  });

  it('keeps the speedometer inside the safe area and clear of the top bar, hint, goals, counter and back button', () => {
    expect(contains(inSafeArea, hud.gauge)).toBe(true);
    for (const other of [hud.topBar, hud.hint, hud.goals, hud.count, hud.back]) {
      expect(overlap(hud.gauge, other)).toBe(false);
    }
  });

  it('puts the ride goal pills in the top left corner and the skip chip in the bottom right, inside the safe area', () => {
    expect(hud.rideGoals.x).toBe(hud.safe.left);
    expect(contains(inSafeArea, hud.skip)).toBe(true);
    expect(hud.skip.x + hud.skip.width).toBe(inSafeArea.x + inSafeArea.width);
    expect(hud.skip.y + hud.skip.height).toBe(inSafeArea.y + inSafeArea.height);
    expect(overlap(hud.skip, hud.gauge)).toBe(false);
    const pills = goalPills(hud.rideGoals, [
      { goal: { type: 'finish' }, chip: '' },
      { goal: { type: 'minHops' }, chip: '×12' },
      { goal: { type: 'minScore' }, chip: '9999' },
    ]);
    const bounds = pillsBounds(pills);
    for (const pill of pills) expect(contains(inSafeArea, pill.rect)).toBe(true);
    expect(bounds && contains(bounds, pills[0]?.rect ?? hud.skip)).toBe(true);
    expect(bounds && overlap(bounds, hud.skip)).toBe(false);
    expect(bounds && overlap(bounds, hud.gauge)).toBe(false);
  });

  const worldOf = (screen: 'build' | 'playing' | 'score'): Rect => {
    const { top, right, bottom, left } = worldInsets(screen, hud, 16);
    return { x: left, y: top, width: width - left - right, height: height - top - bottom };
  };

  it.each(['build', 'playing', 'score'] as const)('keeps the %s world area clear of the strips', (screen) => {
    const world = worldOf(screen);
    expect(world.width).toBeGreaterThan(0);
    expect(world.height).toBeGreaterThan(0);
    for (const strip of hudStrips(screen, hud)) expect(overlap(world, strip)).toBe(false);
  });

  it('draws a bar only while building: the world fills the screen on the ride and under the result', () => {
    expect(hudStrips('build', hud)).toEqual([hud.bottomBar]);
    expect(hudStrips('playing', hud)).toEqual([]);
    expect(hudStrips('score', hud)).toEqual([]);
  });

  it('keeps the top inset the same on every screen and reserves the bottom bar only while building', () => {
    expect(worldInsets('playing', hud, 16).top).toBe(worldInsets('build', hud, 16).top);
    expect(worldOf('score')).toEqual(worldOf('playing'));
    const bottomEdge = (world: Rect): number => world.y + world.height;
    expect(bottomEdge(worldOf('playing'))).toBe(height - Math.max(MIN_INSET, safe.bottom) - 16);
    expect(bottomEdge(worldOf('build'))).toBe(hud.bottomBar.y - 16);
  });

  it('makes the top bar end below the back button and the piece counter', () => {
    expect(hud.topBar.height).toBeGreaterThanOrEqual(hud.back.y + hud.back.height);
    expect(hud.topBar.height).toBeGreaterThanOrEqual(hud.count.y + hud.count.height);
  });

  it('centres a card with both buttons inside the safe area', () => {
    expect(contains(inSafeArea, card)).toBe(true);
    expect(card.x - inSafeArea.x).toBeCloseTo(inSafeArea.x + inSafeArea.width - card.x - card.width);
    expect(card.y - inSafeArea.y).toBeCloseTo(inSafeArea.y + inSafeArea.height - card.y - card.height);
    for (const b of cardButtons) expect(contains(card, b)).toBe(true);
  });

  const point = (p: { x: number; y: number }): Rect => ({ x: p.x, y: p.y, width: 0, height: 0 });
  const rowsOf = (layout: ReturnType<typeof cardLayout>): readonly Rect[] => layout.rows.map((row) => row.rect);

  it('puts one group of stars between the title and the score in the left column', () => {
    const { title, stars, score, rows } = cardLayout(size, safe);
    for (const p of [title, ...stars, score]) expect(contains(card, point(p))).toBe(true);
    const [left, middle, right] = stars;
    if (!left || !middle || !right) throw new Error('expected three stars');
    expect(left.y).toBe(right.y);
    expect(middle.y).toBeLessThan(left.y);
    expect(middle.radius).toBeGreaterThan(left.radius);
    expect(title.y).toBeLessThan(middle.y - middle.radius);
    expect(left.y + left.radius).toBeLessThan(score.y);
    expect(right.x + right.radius).toBeLessThanOrEqual(Math.min(...rows.map((r) => r.rect.x)));
  });

  it('stacks a row per goal right of the stars, above the buttons, with its star, icon, text and mark in order', () => {
    const { rows } = cardLayout(size, safe);
    const buttonsTop = Math.min(...cardButtons.map((b) => b.y));
    expect(rows).toHaveLength(3);
    rows.forEach((row, i) => {
      expect(contains(card, row.rect)).toBe(true);
      expect(row.rect.y + row.rect.height).toBeLessThan(buttonsTop);
      for (const p of [row.star, row.icon, row.text, row.mark]) expect(contains(row.rect, point(p))).toBe(true);
      expect(contains(row.rect, row.bar)).toBe(true);
      expect(row.star.x).toBeLessThan(row.icon.x);
      expect(row.icon.x).toBeLessThan(row.text.x);
      expect(row.text.x + row.wrap).toBeLessThan(row.mark.x);
      expect(row.barText.y).toBeLessThan(row.bar.y);
      expect(row.barText.x).toBe(row.bar.x);
      expect(row.barText.x).toBeLessThan(row.text.x);
      expect(row.barText.x + row.barWrap).toBeLessThan(row.rect.x + row.rect.width);
      for (const other of rowsOf(cardLayout(size, safe)).slice(i + 1)) expect(overlap(row.rect, other)).toBe(false);
    });
  });

  it('makes the last result button the main one and gives it the room of a missing button', () => {
    const three = cardLayout(size, safe, ['levels', 'build', 'next']);
    const two = cardLayout(size, safe, ['levels', 'build']);
    expect(three.main).toBe('next');
    expect(two.main).toBe('build');
    expect(new Set(three.buttons.map((b) => b.width)).size).toBe(1);
    const [levels, build] = two.buttons;
    expect((build?.width ?? 0) - (levels?.width ?? 0)).toBeGreaterThan(0);
    expect((build?.x ?? 0) + (build?.width ?? 0)).toBeCloseTo(
      (three.buttons[2]?.x ?? 0) + (three.buttons[2]?.width ?? 0),
    );
  });

  describe.each([1, 2])('card with %i banner(s)', (count) => {
    const banner = cardLayout(size, safe, undefined, count);
    const top = Math.min(...banner.buttons.map((b) => b.y));

    it('keeps the card, its size and its position as without banners', () => {
      expect(banner.card).toEqual(card);
    });

    it('stacks the banners inside the card, clear of the goal rows and the buttons', () => {
      expect(banner.banners).toHaveLength(count);
      for (const chip of banner.banners) {
        expect(contains(card, chip)).toBe(true);
        for (const row of rowsOf(banner)) expect(overlap(chip, row)).toBe(false);
        expect(chip.y + chip.height).toBeLessThanOrEqual(top);
        for (const b of banner.buttons) expect(overlap(chip, b)).toBe(false);
      }
      banner.banners.slice(1).forEach((chip, i) => {
        expect(overlap(chip, banner.banners[i] ?? chip)).toBe(false);
      });
    });

    it('keeps the stars, the score and the rows inside the card', () => {
      const { title, stars, score } = banner;
      for (const p of [title, ...stars, score]) expect(contains(card, point(p))).toBe(true);
      for (const row of rowsOf(banner)) expect(contains(card, row)).toBe(true);
      for (const b of banner.buttons) expect(contains(card, b)).toBe(true);
    });
  });

  it('puts Back at the top left and the piece counter at the top right, inside the safe area', () => {
    expect(hud.back).toMatchObject({ id: 'back', x: inSafeArea.x });
    expect(contains(inSafeArea, hud.back)).toBe(true);
    expect(contains(inSafeArea, hud.count)).toBe(true);
    expect(hud.count.x + hud.count.width).toBe(inSafeArea.x + inSafeArea.width);
    for (const p of [hud.countIcon, hud.countText]) expect(contains(hud.count, point(p))).toBe(true);
    expect(hud.goals.x).toBeGreaterThan(hud.back.x + hud.back.width);
    expect(hud.goals.x + hud.goals.width).toBeLessThan(hud.count.x);
    for (const b of hud.barButtons) expect(overlap(b, hud.back)).toBe(false);
  });

  it('lines the goal pills up between Back and the counter, star first, apart from each other', () => {
    const views = [
      { goal: { type: 'finish' }, chip: '' },
      { goal: { type: 'minHops' }, chip: '×12' },
      { goal: { type: 'minScore' }, chip: '9999' },
    ];
    const pills = goalPills(hud.goals, views);
    pills.forEach((pill, i) => {
      expect(pill.rect.y).toBe(hud.goals.y);
      expect(pill.rect.height).toBe(hud.goals.height);
      expect(contains(pill.rect, point(pill.star))).toBe(true);
      expect(contains(pill.rect, point(pill.text))).toBe(true);
      if (pill.icon) expect(pill.star.x).toBeLessThan(pill.icon.x);
      if (pill.icon) expect(pill.icon.x).toBeLessThan(pill.text.x);
      for (const other of pills.slice(i + 1)) expect(overlap(pill.rect, other.rect)).toBe(false);
    });
    expect(pills[2]?.icon).toBeUndefined();
    const room = (chip: string, pill = pills[1]): number =>
      (pill?.rect.x ?? 0) + (pill?.rect.width ?? 0) - (pill?.text.x ?? 0) - chip.length * PILL_CHAR;
    expect(room('28')).toBeGreaterThan(0);
  });

  it('shows only the pieces of the level and still undo, clear and ride', () => {
    const limited = hudLayout(size, safe, ['curve-down', 'straight']);
    expect(limited.barButtons.map((b) => b.id)).toEqual(['straight', 'curve-down', 'undo', 'clear', 'ride']);
    for (const b of limited.barButtons) expect(contains(limited.bottomBar, b)).toBe(true);
    for (const b of limited.barButtons) {
      for (const other of limited.barButtons.filter((o) => o.id !== b.id)) expect(overlap(b, other)).toBe(false);
    }
  });

  it('hits the button under the finger', () => {
    for (const b of hud.barButtons) {
      expect(hitButton(hud.barButtons, { x: b.x + b.width / 2, y: b.y + b.height / 2 })).toBe(b.id);
    }
  });
});

describe('iconLabel', () => {
  const button = { x: 100, y: 50, width: 200, height: 60 };

  it.each([40, 90, 150])('centres the icon and a %i dp label as one group', (labelWidth) => {
    const { icon, label } = iconLabel(button, labelWidth);
    if (!icon) throw new Error('expected an icon');
    const left = icon.x - 12;
    const right = label.x + labelWidth / 2;
    expect((left + right) / 2).toBe(200);
    expect(label.x - labelWidth / 2 - (icon.x + 12)).toBe(10);
    expect([icon.y, label.y]).toEqual([50, 50]);
  });

  it('drops the icon and centres the label alone once both would crowd the edges', () => {
    expect(iconLabel(button, 200 - 24 - 10 - 16).icon).toBeDefined();
    expect(iconLabel(button, 200 - 24 - 10 - 15)).toEqual({ icon: undefined, label: { x: 200, y: 50 } });
  });
});

describe('piece grid', () => {
  const rows = (width: number): number =>
    new Set(
      hudLayout({ width, height: 800 }, none)
        .barButtons.filter((b) => b.id !== 'ride' && b.id !== 'clear')
        .map((b) => b.y),
    ).size;

  it('shrinks the buttons to 56 dp first and wraps into rows only when even those do not fit', () => {
    expect([rows(844), rows(512), rows(511), rows(390)]).toEqual([1, 1, 2, 3]);
  });

  it('sizes the tools 64 dp while they fit one row, 56 dp when only that fits, and keeps Clear in step', () => {
    const sizes = (width: number): number[] =>
      hudLayout({ width, height: 800 }, none)
        .barButtons.filter((b) => b.id !== 'ride')
        .map((b) => b.width);
    expect(new Set(sizes(844))).toEqual(new Set([64]));
    expect(new Set(sizes(512))).toEqual(new Set([56]));
    expect(new Set(sizes(390))).toEqual(new Set([64]));
  });

  it('takes the bar height from the grid', () => {
    expect(hudLayout({ width: 844, height: 390 }, none).bottomBar.height).toBe(102);
    expect(hudLayout({ width: 390, height: 844 }, none).bottomBar.height).toBe(230);
  });
});

describe('buttonLayout', () => {
  const size = { width: 844, height: 390 };

  it('shows the chosen result buttons on the score screen and nothing during playback', () => {
    expect(buttonLayout('score', size, none).map((b) => b.id)).toEqual(['levels', 'build', 'next']);
    expect(buttonLayout('score', size, none, { result: ['levels', 'build'] }).map((b) => b.id)).toEqual([
      'levels',
      'build',
    ]);
    expect(buttonLayout('playing', size, none)).toEqual([]);
    const hud = hudLayout(size, none);
    expect(buttonLayout('build', size, none)).toEqual([...hud.barButtons, hud.back]);
  });

  // e2e/smoke.spec.ts taps this point on the Pixel 7 landscape viewport to skip a ride
  it('keeps every result button away from the tap-anywhere point of the smoke test', () => {
    const score = buttonLayout('score', { width: 863, height: 360 }, none);
    expect(hitButton(score, { x: 400, y: 120 })).toBeUndefined();
  });

  it('shows only the confirmation buttons while confirming a clear', () => {
    expect(buttonLayout('build', size, none, { confirming: true }).map((b) => b.id)).toEqual(['confirm', 'cancel']);
  });

  it('hits nothing outside a target', () => {
    const [first] = buttonLayout('build', size, none);
    if (!first) throw new Error('expected buttons');
    expect(hitButton([first], { x: first.x - 1, y: first.y })).toBeUndefined();
    expect(hitButton([first], { x: first.x, y: first.y - 1 })).toBeUndefined();
    expect(hitButton([first], { x: first.x + first.width, y: first.y })).toBeUndefined();
    expect(hitButton([first], { x: first.x, y: first.y + first.height })).toBeUndefined();
  });
});

describe('result card banners', () => {
  it('leaves the layout untouched with no banners', () => {
    const size = { width: 640, height: 360 };
    expect(cardLayout(size, none, undefined, 0)).toEqual({ ...cardLayout(size, none), banners: [] });
  });

  it('shows at most two banners and moves the buttons for the hit test too', () => {
    const size = { width: 640, height: 360 };
    expect(cardLayout(size, none, undefined, 5).banners).toHaveLength(2);
    expect(buttonLayout('score', size, none, { banners: 1 })).toEqual(cardLayout(size, none, undefined, 1).buttons);
  });
});

describe('result buttons', () => {
  it.each([2, 3])('spreads %i buttons 60 dp tall across the card with even gaps, the main one last', (count) => {
    const ids = (['levels', 'build', 'next'] as const).slice(0, count);
    const { buttons, card, main } = cardLayout({ width: 640, height: 360 }, none, ids);
    expect(buttons.map((b) => b.id)).toEqual(ids);
    expect(main).toBe(ids.at(-1));
    expect(new Set(buttons.map((b) => b.height))).toEqual(new Set([60]));
    for (const b of buttons) expect(b.width).toBeGreaterThanOrEqual(MIN_TARGET);
    const gaps = buttons.slice(1).map((b, i) => b.x - ((buttons[i]?.x ?? 0) + (buttons[i]?.width ?? 0)));
    expect(new Set(gaps).size).toBe(1);
    expect(buttons[0]?.x).toBe(card.x + 16);
    expect((buttons.at(-1)?.x ?? 0) + (buttons.at(-1)?.width ?? 0)).toBeCloseTo(card.x + card.width - 16);
    expect(gaps[0] ?? 0).toBeGreaterThan(0);
  });

  it('keeps the result buttons at least 48 dp tall on the smallest phone', () => {
    const { buttons } = cardLayout({ width: 568, height: 320 }, { top: 24, right: 0, bottom: 16, left: 48 });
    for (const b of buttons) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(MIN_TARGET);
  });
});

describe('640 x 360 screen', () => {
  const size = { width: 640, height: 360 };
  const hud = hudLayout(size, none);

  it('keeps every build button on one row, Clear left of the tools and Ride at the right', () => {
    expect(new Set(hud.barButtons.filter((b) => b.id !== 'ride').map((b) => b.y)).size).toBe(1);
    const x = (id: string): number => hud.barButtons.find((b) => b.id === id)?.x ?? Number.NaN;
    expect(x('clear')).toBeLessThan(x('straight'));
    expect(x('undo')).toBeLessThan(x('ride'));
  });

  it('keeps Clear and the tools at 64 dp and Ride at 80 dp with the four pieces', () => {
    const sizes = hud.barButtons.map((b) => [b.id, b.width, b.height]);
    expect(sizes).toEqual([
      ['straight', 64, 64],
      ['curve-down', 64, 64],
      ['curve-up', 64, 64],
      ['bump', 64, 64],
      ['undo', 64, 64],
      ['clear', 64, 64],
      ['ride', 80, 80],
    ]);
  });

  it('shrinks Clear and the tools to 56 dp when six pieces and undo only fit one row that way', () => {
    expect(barButtonSize(7, 640 - 2 * MIN_INSET)).toBe(56);
    expect(barButtonSize(6, 640 - 2 * MIN_INSET)).toBe(64);
  });

  it('leaves room for the world above the bottom bar', () => {
    expect(hud.bottomBar.y - hud.topBar.height).toBeGreaterThanOrEqual(200);
  });
});

describe('844 x 390 screen', () => {
  const hud = hudLayout({ width: 844, height: 390 }, none);

  it('keeps Clear and the tools at 64 dp and Ride at 80 dp, all on one row', () => {
    expect(hud.barButtons.map((b) => b.width)).toEqual([64, 64, 64, 64, 64, 64, 80]);
    expect(new Set(hud.barButtons.filter((b) => b.id !== 'ride').map((b) => b.y)).size).toBe(1);
  });

  it('keeps the tools at 64 dp even with six pieces and undo in one row', () => {
    expect(barButtonSize(7, 844 - 2 * MIN_INSET)).toBe(64);
  });

  it('lifts the bar over the lip of the buttons so the lip of Ride is never cut', () => {
    const ride = hud.barButtons.find((b) => b.id === 'ride');
    expect(390 - ((ride?.y ?? 0) + (ride?.height ?? 0))).toBe(MIN_INSET + 6);
  });
});

describe('every interactive rectangle', () => {
  const size = { width: 640, height: 360 };
  const insets = { top: 24, right: 0, bottom: 16, left: 48 };

  it('is at least 48 dp on both sides, in the build bar, the dialogs and the menus', () => {
    const rects: Rect[] = [
      ...hudLayout(size, insets).barButtons,
      ...confirmLayout(size, insets).buttons,
      ...cardLayout(size, insets).buttons,
      homeLayout(size, insets).play,
      worldMapLayout(size, insets, 3).header.back,
    ];
    for (const rect of rects) expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(48);
  });

  it('is at least 48 dp for every world card and level cell', () => {
    const slots = [...worldMapLayout(size, insets, 3).slots, ...levelSelectLayout(size, insets, 10).slots];
    for (const rect of slots) expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(48);
  });

  it('defines the minimum target as 48 dp', () => {
    expect(MIN_TARGET).toBe(48);
  });
});

describe('menu layouts at the mockup size', () => {
  // B4 put the cards 66 dp from the top, under the lip of the back button; they now start 12 dp below it
  it('matches B4-levels on an 844 dp screen: 128 dp wide cards, 18 dp apart, centred, below the header', () => {
    const { slots, gap } = levelSelectLayout({ width: 844, height: 390 }, none, 10);
    expect(gap).toBe(18);
    expect(slots.slice(0, 2)).toEqual([
      { x: 66, y: 74, width: 128, height: 120 },
      { x: 212, y: 74, width: 128, height: 120 },
    ]);
    expect(slots[5]).toEqual({ x: 66, y: 218, width: 128, height: 120 });
  });

  it('matches B4-map on an 844 dp screen: 236 dp wide cards, 26 dp apart', () => {
    const { slots, gap } = worldMapLayout({ width: 844, height: 390 }, none, 3);
    expect(gap).toBe(26);
    expect(slots.map((r) => [r.x, r.y, r.width])).toEqual([
      [42, 74, 236],
      [304, 74, 236],
      [566, 74, 236],
    ]);
  });

  it('draws the title for 844 dp and scales it down on a narrower screen', () => {
    expect(homeLayout({ width: 844, height: 390 }, none).titleSizes).toEqual([74, 62]);
    expect(homeLayout({ width: 640, height: 360 }, none).titleSizes).toEqual([56, 47]);
  });
});

describe('menu layouts', () => {
  const sizes = [
    { name: '640x360', size: { width: 640, height: 360 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    {
      name: '640x360 notched',
      size: { width: 640, height: 360 },
      insets: { top: 24, right: 0, bottom: 16, left: 48 },
    },
    {
      name: '568x320 side notches',
      size: { width: 568, height: 320 },
      insets: { top: 0, right: 59, bottom: 21, left: 59 },
    },
    { name: '568x320', size: { width: 568, height: 320 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    { name: '844x390', size: { width: 844, height: 390 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    { name: '844x390 notched', size: { width: 844, height: 390 }, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
  ];
  const inside = (rect: Rect, size: { width: number; height: number }, safe: Insets): boolean =>
    rect.x >= Math.max(MIN_INSET, safe.left) &&
    rect.y >= Math.max(MIN_INSET, safe.top) &&
    rect.x + rect.width <= size.width - Math.max(MIN_INSET, safe.right) &&
    rect.y + rect.height <= size.height - Math.max(MIN_INSET, safe.bottom);
  const apart = (a: Rect, b: Rect): boolean =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  describe.each(sizes)('on $name', ({ size, insets }) => {
    it('keeps the home buttons on screen and apart', () => {
      const { play, titleBox, stage } = homeLayout(size, insets);
      for (const rect of [play, titleBox]) expect(inside(rect, size, insets)).toBe(true);
      expect(play.x + play.width).toBeLessThanOrEqual(stage.x);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(stage.x);
    });

    it.each([1, 2, 4])('fits %i world cards in a row below the header', (count) => {
      const { header, slots } = worldMapLayout(size, insets, count);
      expect(slots).toHaveLength(count);
      for (const rect of [...slots, header.back, header.title, header.total])
        expect(inside(rect, size, insets)).toBe(true);
      for (const slot of slots) expect(slot.y).toBeGreaterThanOrEqual(header.back.y + header.back.height);
      slots.slice(1).forEach((slot, i) => {
        expect(apart(slots[i] ?? slot, slot)).toBe(true);
      });
      expect(apart(header.back, header.title)).toBe(true);
      expect(apart(header.title, header.total)).toBe(true);
    });

    it('fits ten level cells in two rows without overlap', () => {
      const { header, slots } = levelSelectLayout(size, insets, 10);
      expect(slots).toHaveLength(10);
      slots.forEach((slot, i) => {
        expect(inside(slot, size, insets)).toBe(true);
        expect(slot.y).toBeGreaterThanOrEqual(header.back.y + header.back.height);
        for (const other of slots.slice(i + 1)) expect(apart(slot, other)).toBe(true);
      });
      expect(new Set(slots.map((s) => s.y)).size).toBe(2);
    });

    it.each([
      ['level', (): ReturnType<typeof levelSelectLayout> => levelSelectLayout(size, insets, 10)],
      ['world', (): ReturnType<typeof worldMapLayout> => worldMapLayout(size, insets, 3)],
    ])('starts the %s cards at least 12 dp below the lip of the back button', (_, layoutOf) => {
      const { header, slots } = layoutOf();
      const lipBottom = header.back.y + header.back.height + UI.lip;
      expect(HEADER_GAP).toBeGreaterThanOrEqual(12);
      for (const slot of slots) expect(slot.y - lipBottom).toBeGreaterThanOrEqual(HEADER_GAP);
      for (const pill of [header.title, header.total]) expect(pill.y + pill.height).toBeLessThanOrEqual(lipBottom);
    });

    it('spaces the level cards by the same gap of at least 12 dp across and down, counted from under the lip', () => {
      const { slots } = levelSelectLayout(size, insets, 10);
      const [first, second, , , , below] = slots;
      if (!first || !second || !below) throw new Error('expected two rows of five');
      const across = second.x - (first.x + first.width);
      const down = below.y - (first.y + first.height + UI.lip);
      expect(across).toBeCloseTo(down, 9);
      expect(across).toBeGreaterThanOrEqual(12);
    });

    it.each([
      ['level', (): Rect[] => [...levelSelectLayout(size, insets, 10).slots]],
      ['world', (): Rect[] => [...worldMapLayout(size, insets, 3).slots]],
    ])('keeps the same margin left and right of the %s cards, at least the safe inset', (_, slotsOf) => {
      const slots = slotsOf();
      const left = Math.min(...slots.map((r) => r.x));
      const right = size.width - Math.max(...slots.map((r) => r.x + r.width));
      expect(left).toBeCloseTo(right, 9);
      expect(left).toBeGreaterThanOrEqual(Math.max(MIN_INSET, insets.left, insets.right));
    });

    it('keeps the cards and their lips above the grass of the backdrop', () => {
      const horizon = size.height - MENU_HORIZON_DP;
      for (const slot of [...levelSelectLayout(size, insets, 10).slots, ...worldMapLayout(size, insets, 3).slots])
        expect(slot.y + slot.height + UI.lip).toBeLessThanOrEqual(horizon);
    });

    it('fits the home title and Play button left of the showcase slide, which stands on the horizon', () => {
      const { stage, horizon, play, playIcon, playLabel } = homeLayout(size, insets);
      expect(stage.y + stage.height).toBe(horizon);
      expect(horizon).toBe(size.height - MENU_HORIZON_DP);
      expect(stage.x + stage.width).toBeLessThanOrEqual(size.width - Math.max(MIN_INSET, insets.right));
      expect(playIcon.x).toBeGreaterThan(play.x);
      expect(playLabel.x).toBeGreaterThan(playIcon.x);
      expect(playLabel.x + playLabel.width).toBeCloseTo(play.x + play.width, 9);
    });
  });
});

describe('rewardLayout', () => {
  const variants = [
    { size: { width: 568, height: 320 }, insets: none },
    { size: { width: 568, height: 320 }, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
    { size: { width: 640, height: 360 }, insets: none },
    { size: { width: 844, height: 390 }, insets: notched },
    { size: { width: 2400, height: 1080 }, insets: none },
  ];

  it.each(variants)(
    'fits the card, the picture and the buttons in the safe area on $size.width dp',
    ({ size, insets }) => {
      const { card, picture, disc, title, name, buttons } = rewardLayout(size, insets);
      const safe = {
        x: insets.left,
        y: insets.top,
        width: size.width - insets.left - insets.right,
        height: size.height - insets.top - insets.bottom,
      };
      const inside = (outer: Rect, inner: Rect): boolean =>
        inner.x >= outer.x - 1e-6 &&
        inner.y >= outer.y - 1e-6 &&
        inner.x + inner.width <= outer.x + outer.width + 1e-6 &&
        inner.y + inner.height <= outer.y + outer.height + 1e-6;
      expect(inside(safe, card)).toBe(true);
      expect(inside(card, picture)).toBe(true);
      for (const button of buttons) {
        expect(inside(card, button)).toBe(true);
        expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(MIN_TARGET);
      }
      expect(title.y).toBeLessThan(picture.y);
      expect(picture.y + picture.height).toBeLessThanOrEqual(name.y);
      expect(name.y).toBeLessThan(buttons[0]?.y ?? 0);
      expect(disc.radius).toBeGreaterThan(0);
    },
  );

  it('puts Later left of Wear it, apart, and hands only their taps to the window', () => {
    const { buttons } = rewardLayout({ width: 640, height: 360 }, none);
    expect(buttons.map((b) => b.id)).toEqual(['later', 'wear']);
    const [later, wear] = buttons;
    if (!later || !wear) throw new Error('expected two buttons');
    expect(later.x + later.width).toBeLessThan(wear.x);
    const set = buttonLayout('score', { width: 640, height: 360 }, none, { reward: true });
    expect(set).toEqual(buttons);
    expect(hitButton(set, { x: wear.x + 1, y: wear.y + 1 })).toBe('wear');
    expect(hitButton(set, { x: 2, y: 2 })).toBeUndefined();
  });
});
