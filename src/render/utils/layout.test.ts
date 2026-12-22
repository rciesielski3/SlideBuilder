import { describe, expect, it } from 'vitest';
import {
  buttonLayout,
  cardLayout,
  CLEAR_GAP,
  confirmLayout,
  hitButton,
  hudLayout,
  hudStrips,
  MIN_INSET,
  outcomeRow,
  RIDE_GAP,
  worldInsets,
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

  it('keeps targets at least 64 px, apart and inside the safe area', () => {
    for (const buttons of [hud.barButtons, cardButtons]) {
      buttons.forEach((b, i) => {
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(64);
        expect(contains(inSafeArea, b)).toBe(true);
        for (const other of buttons.slice(i + 1)) expect(overlap(b, other)).toBe(false);
      });
    }
  });

  it('makes Ride larger than the equal other buttons and sets it apart at the right', () => {
    const tools = hud.barButtons.filter((b) => b.id !== 'ride');
    const ride = hud.barButtons.find((b) => b.id === 'ride');
    if (!ride) throw new Error('no ride button');
    expect(new Set(tools.map((b) => `${String(b.width)}x${String(b.height)}`))).toEqual(new Set(['64x64']));
    expect(Math.min(ride.width, ride.height)).toBeGreaterThan(64);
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

  it('places the card icons and labels inside their buttons, icon first', () => {
    const { icons, labels } = cardLayout(size, safe);
    for (const b of cardButtons) {
      if (b.id !== 'build' && b.id !== 'replay') throw new Error(`unexpected ${b.id}`);
      for (const point of [icons[b.id], labels[b.id]]) {
        expect(contains(b, { ...point, width: 0, height: 0 })).toBe(true);
      }
      expect(labels[b.id].x).toBeGreaterThan(icons[b.id].x);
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

  it('wraps into rows instead of shrinking on a narrow screen', () => {
    expect([rows(844), rows(560), rows(559), rows(390)]).toEqual([1, 1, 2, 3]);
  });

  it('takes the bar height from the grid', () => {
    expect(hudLayout({ width: 844, height: 390 }, none).bottomBar.height).toBe(96);
    expect(hudLayout({ width: 390, height: 844 }, none).bottomBar.height).toBe(224);
  });
});

describe('buttonLayout', () => {
  const size = { width: 844, height: 390 };

  it('shows Build and replay on the score screen and nothing during playback', () => {
    expect(buttonLayout('score', size, none).map((b) => b.id)).toEqual(['build', 'replay']);
    expect(buttonLayout('playing', size, none)).toEqual([]);
    expect(buttonLayout('build', size, none)).toEqual(hudLayout(size, none).barButtons);
  });

  // e2e/smoke.spec.ts taps this point on the Pixel 7 landscape viewport to skip and to replay
  it('keeps Build away from the tap-anywhere point of the smoke test', () => {
    const score = buttonLayout('score', { width: 863, height: 360 }, none);
    expect(hitButton(score, { x: 400, y: 120 })).not.toBe('build');
  });

  it('shows only the confirmation buttons while confirming a clear', () => {
    expect(buttonLayout('build', size, none, true).map((b) => b.id)).toEqual(['cancel', 'confirm']);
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

describe('640 x 360 screen', () => {
  const size = { width: 640, height: 360 };
  const hud = hudLayout(size, none);

  it('keeps every build button on one row, Clear left of the tools and Ride at the right', () => {
    expect(new Set(hud.barButtons.filter((b) => b.id !== 'ride').map((b) => b.y)).size).toBe(1);
    const x = (id: string): number => hud.barButtons.find((b) => b.id === id)?.x ?? Number.NaN;
    expect(x('clear')).toBeLessThan(x('straight'));
    expect(x('undo')).toBeLessThan(x('ride'));
  });

  it('leaves room for the world above the bottom bar', () => {
    expect(hud.bottomBar.y - hud.topBar.height).toBeGreaterThanOrEqual(200);
  });
});
