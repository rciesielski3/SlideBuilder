import { describe, expect, it } from 'vitest';
import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import {
  buttonLayout,
  cardLayout,
  barButtonSize,
  BUTTON_SIZE,
  CLEAR_GAP,
  HEADER_GAP,
  confirmLayout,
  hitButton,
  homeLayout,
  hudLayout,
  hudStrips,
  levelSelectLayout,
  MENU_HORIZON_DP,
  MIN_INSET,
  MIN_TARGET,
  outcomeRow,
  RIDE_GAP,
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
    expect(contains(hud.bottomBar, hud.barPanel)).toBe(true);
  });

  it('keeps every target at least 48 dp, apart and inside the safe area', () => {
    for (const buttons of [hud.barButtons, cardButtons]) {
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
    expect(overlap(ride, hud.barPanel)).toBe(false);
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
    expect(overlap(clear, hud.barPanel)).toBe(false);
  });

  it('centres the confirmation with its two buttons inside the safe area', () => {
    const { card: modal, buttons, icons, labels } = confirmLayout(size, safe);
    expect(contains(inSafeArea, modal)).toBe(true);
    expect(buttons.map((b) => b.id)).toEqual(['cancel', 'confirm']);
    expect(overlap(buttons[0] as Rect, buttons[1] as Rect)).toBe(false);
    for (const b of buttons) {
      expect(contains(modal, b)).toBe(true);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(64);
      if (b.id !== 'cancel' && b.id !== 'confirm') throw new Error(`unexpected ${b.id}`);
      expect(contains(b, { ...icons[b.id], width: 0, height: 0 })).toBe(true);
      expect(contains(b, { ...labels[b.id], width: 0, height: 0 })).toBe(true);
    }
  });

  it('keeps the top texts in the top bar and apart', () => {
    for (const rect of [hud.speed, hud.hint]) {
      expect(contains(hud.topBar, rect)).toBe(true);
      expect(contains(inSafeArea, rect)).toBe(true);
    }
    expect(overlap(hud.speed, hud.hint)).toBe(false);
    expect(contains(hud.speed, hud.count)).toBe(true);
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

  it('reserves the bottom bar only on the build screen, without moving the camera from ride to score', () => {
    expect(hudStrips('build', hud)).toEqual([hud.topBar, hud.bottomBar]);
    expect(hudStrips('playing', hud)).toEqual([hud.topBar]);
    expect(hudStrips('score', hud)).toEqual([hud.topBar]);
    expect(worldOf('score')).toEqual(worldOf('playing'));
    const bottomEdge = (world: Rect): number => world.y + world.height;
    expect(bottomEdge(worldOf('playing'))).toBe(height - Math.max(MIN_INSET, safe.bottom) - 16);
    expect(bottomEdge(worldOf('build'))).toBe(hud.bottomBar.y - 16);
  });

  it('makes the top bar no taller than the speed panel', () => {
    expect(hud.topBar.height).toBe(hud.speed.y + hud.speed.height);
  });

  it('centres a card with both buttons inside the safe area', () => {
    expect(contains(inSafeArea, card)).toBe(true);
    expect(card.x - inSafeArea.x).toBeCloseTo(inSafeArea.x + inSafeArea.width - card.x - card.width);
    expect(card.y - inSafeArea.y).toBeCloseTo(inSafeArea.y + inSafeArea.height - card.y - card.height);
    for (const b of cardButtons) expect(contains(card, b)).toBe(true);
  });

  it('fits the outcome, the stars, the score and the checklist above the buttons inside the card', () => {
    const { outcome, stars, score, checklist } = cardLayout(size, safe);
    const points = [outcome, ...stars, score, ...checklist.flatMap((row) => [row.mark, row.text])];
    for (const point of points) expect(contains(card, { ...point, width: 0, height: 0 })).toBe(true);
    const buttonsTop = Math.min(...cardButtons.map((b) => b.y));
    expect(Math.max(...checklist.map((row) => row.text.y))).toBeLessThan(buttonsTop - 8);
    expect(stars.map((s) => s.y)).toEqual([stars[0]?.y, stars[0]?.y, stars[0]?.y]);
    expect([outcome.y, stars[0]?.y ?? 0, score.y, ...checklist.map((r) => r.text.y)]).toEqual(
      [...[outcome.y, stars[0]?.y ?? 0, score.y, ...checklist.map((r) => r.text.y)]].sort((a, b) => a - b),
    );
    expect(checklist.every((row) => row.mark.x < row.text.x)).toBe(true);
  });

  describe.each([1, 2])('card with %i banner(s)', (count) => {
    const banner = cardLayout(size, safe, undefined, count);
    const rows = banner.checklist.map((row) => row.text.y);
    const top = Math.min(...banner.buttons.map((b) => b.y));

    it('keeps the card, its size and its position as without banners', () => {
      expect(banner.card).toEqual(card);
    });

    it('stacks the banners inside the card, clear of the checklist and the buttons', () => {
      expect(banner.banners).toHaveLength(count);
      for (const chip of banner.banners) {
        expect(contains(card, chip)).toBe(true);
        expect(chip.y).toBeGreaterThan(Math.max(...rows) + 9);
        expect(chip.y + chip.height).toBeLessThanOrEqual(top);
        for (const b of banner.buttons) expect(overlap(chip, b)).toBe(false);
      }
      banner.banners.slice(1).forEach((chip, i) => {
        expect(overlap(chip, banner.banners[i] ?? chip)).toBe(false);
      });
    });

    it('keeps the outcome, stars, score and checklist apart inside the card', () => {
      const { outcome, stars, score } = banner;
      const points = [outcome, ...stars, score, ...banner.checklist.flatMap((row) => [row.mark, row.text])];
      for (const point of points) expect(contains(card, { ...point, width: 0, height: 0 })).toBe(true);
      expect(banner.outcome.y + 20).toBeLessThan((stars[0]?.y ?? 0) - 15);
      expect((stars[0]?.y ?? 0) + 15).toBeLessThan(Math.min(...rows) - 9);
      expect((stars[2]?.x ?? 0) + 15).toBeLessThan(score.x - 40);
      for (const b of banner.buttons) expect(contains(card, b)).toBe(true);
    });
  });

  it('lays three goals out in the top bar left of the piece counter, apart from each other', () => {
    expect(hud.goals).toHaveLength(3);
    hud.goals.forEach(({ cell, icon, text }, i) => {
      expect(contains(hud.topBar, cell)).toBe(true);
      expect(contains(inSafeArea, cell)).toBe(true);
      expect(overlap(cell, hud.count)).toBe(false);
      expect(contains(cell, { ...icon, width: 0, height: 0 })).toBe(true);
      expect(contains(cell, { ...text, width: 0, height: 0 })).toBe(true);
      expect(icon.x).toBeLessThan(text.x);
      for (const other of hud.goals.slice(i + 1)) expect(overlap(cell, other.cell)).toBe(false);
    });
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

describe('outcomeRow', () => {
  it.each([40, 90, 150])('centres the icon and a %i px label as one group', (labelWidth) => {
    const { icon, label } = outcomeRow({ x: 200, y: 50 }, labelWidth);
    const left = icon.x - 20;
    const right = label.x + labelWidth / 2;
    expect((left + right) / 2).toBe(200);
    expect(label.x - labelWidth / 2 - (icon.x + 20)).toBe(12);
    expect([icon.y, label.y]).toEqual([50, 50]);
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
    expect(buttonLayout('build', size, none)).toEqual(hudLayout(size, none).barButtons);
  });

  // e2e/smoke.spec.ts taps this point on the Pixel 7 landscape viewport to skip a ride
  it('keeps every result button away from the tap-anywhere point of the smoke test', () => {
    const score = buttonLayout('score', { width: 863, height: 360 }, none);
    expect(hitButton(score, { x: 400, y: 120 })).toBeUndefined();
  });

  it('shows only the confirmation buttons while confirming a clear', () => {
    expect(buttonLayout('build', size, none, { confirming: true }).map((b) => b.id)).toEqual(['cancel', 'confirm']);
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
  it.each([2, 3])('splits the card evenly among %i buttons, none under 64 px', (count) => {
    const ids = (['levels', 'build', 'next'] as const).slice(0, count);
    const { buttons, card } = cardLayout({ width: 640, height: 360 }, none, ids);
    expect(buttons.map((b) => b.id)).toEqual(ids);
    expect(new Set(buttons.map((b) => b.width)).size).toBe(1);
    for (const b of buttons) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(64);
    const gaps = buttons.slice(1).map((b, i) => b.x - ((buttons[i]?.x ?? 0) + (buttons[i]?.width ?? 0)));
    expect(new Set(gaps).size).toBe(1);
    expect(buttons[0]?.x).toBe(card.x + 16);
    expect(gaps[0] ?? 0).toBeGreaterThan(0);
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
