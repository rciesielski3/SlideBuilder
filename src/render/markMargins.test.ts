import { describe, expect, it, vi } from 'vitest';
import { HAIR_COLOURS } from '../content/skins';
import { WORLDS } from '../content/worlds';
import { freshProgress, type Point, type Progress, type WorldDef } from '../core';
import { drawOverlay } from './drawMenu';
import { recordCalls, TEST_WORLD } from './testFixtures';
import { UI } from './theme';
import type { IconSpec, MenuItem } from './ui/types';
import type { Rect } from './utils/layout';
import { LOCK_AT, LOCK_SCALE, LOOK_TABS, lookLayout } from './utils/lookLayout';
import { menuView } from './utils/menuView';

vi.mock('phaser', () => ({
  Math: {
    Vector2: class {
      constructor(
        readonly x: number,
        readonly y: number,
      ) {}
    },
  },
}));

const MARGIN = 8;
const EPSILON = 0.001;
// measured in Chromium, as shares of the font size: a digit's ink width and its reach above and below the text's centre
const DIGIT = { width: 0.62, above: 0.34, below: 0.4 } as const;
const FRAME = {
  locked: { radius: 16, inset: 1.5 },
  card: { radius: 16, inset: 1.5 },
  selected: { radius: 16, inset: 1.5 },
  worn: { radius: 13, inset: 2 },
} as const;

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const sideNotches = { top: 0, right: 59, bottom: 21, left: 59 };
const corner = { top: 24, right: 0, bottom: 16, left: 48 };
const SCREENS = [
  { name: '568x320', size: { width: 568, height: 320 }, safe: none },
  { name: '568x320 notched', size: { width: 568, height: 320 }, safe: sideNotches },
  { name: '640x360', size: { width: 640, height: 360 }, safe: none },
  { name: '640x360 notched', size: { width: 640, height: 360 }, safe: corner },
  { name: '844x390', size: { width: 844, height: 390 }, safe: none },
  { name: '844x390 notched', size: { width: 844, height: 390 }, safe: corner },
] as const;

const around = ({ x, y }: Point, radius: number, from = 0, to = 2 * Math.PI): Point[] =>
  Array.from({ length: 73 }, (_, i) => {
    const angle = from + ((to - from) * i) / 72;
    return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) };
  });

const unit = (from: Point, to: Point): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
};

// Phaser mitres the joins of a stroked path, so a sharp tip reaches far past half the line
const closedStroke = (points: readonly Point[], half: number): Point[] => {
  const ring = points.filter((p, i) => {
    const next = points[(i + 1) % points.length] ?? p;
    return Math.hypot(next.x - p.x, next.y - p.y) > EPSILON;
  });
  return ring.flatMap((p, i) => {
    const u = unit(p, ring[(i + ring.length - 1) % ring.length] ?? p);
    const w = unit(p, ring[(i + 1) % ring.length] ?? p);
    const sine = Math.sin(Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y))) / 2);
    const bisector = Math.hypot(u.x + w.x, u.y + w.y);
    if (bisector < EPSILON) return around(p, half);
    const reach = half / sine / bisector;
    return [{ x: p.x - (u.x + w.x) * reach, y: p.y - (u.y + w.y) * reach }, ...around(p, half)];
  });
};

const roundedRect = (x: number, y: number, width: number, height: number, radius: number, grow: number): Point[] =>
  [
    { x: x + radius, y: y + radius },
    { x: x + width - radius, y: y + radius },
    { x: x + radius, y: y + height - radius },
    { x: x + width - radius, y: y + height - radius },
  ].flatMap((centre) => around(centre, radius + grow));

/** Every point the outline of an icon reaches, read back from the calls that draw it. */
const drawn = (icon: IconSpec): Point[] => {
  const calls = recordCalls((gfx) => {
    drawOverlay(gfx, { items: [], texts: [], icons: [icon] }, undefined);
  });
  let half = 0;
  return calls.flatMap(([name, ...args]): Point[] => {
    const n = args as number[];
    const [x = 0, y = 0, a = 0, b = 0, c = 0] = n;
    switch (name) {
      case 'lineStyle':
        half = x / 2;
        return [];
      case 'fillCircle':
        return around({ x, y }, a);
      case 'strokeCircle':
        return around({ x, y }, a + half);
      case 'fillRect':
        return roundedRect(x, y, a, b, 0, 0);
      case 'strokeRect':
        return [-half, a + half].flatMap((dx) => [-half, b + half].map((dy) => ({ x: x + dx, y: y + dy })));
      case 'fillRoundedRect':
        return roundedRect(x, y, a, b, c, 0);
      case 'arc':
        return [...around({ x, y }, a + half, b, c <= b ? c + 2 * Math.PI : c)];
      case 'lineBetween':
        return [...around({ x, y }, half), ...around({ x: a, y: b }, half)];
      case 'strokePoints':
        return closedStroke(args[0] as readonly Point[], half);
      default:
        return [];
    }
  });
};

const bounds = (points: readonly Point[]): Rect => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

// how far inside the inner edge of a rounded frame a point lies
const depth = ({ x, y }: Point, rect: Rect, { radius, inset }: (typeof FRAME)[keyof typeof FRAME]): number => {
  const inner = radius - inset;
  const qx = Math.abs(x - rect.x - rect.width / 2) - (rect.width / 2 - inset - inner);
  const qy = Math.abs(y - rect.y - rect.height / 2) - (rect.height / 2 - inset - inner);
  return inner - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
};

const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.width <= b.x + EPSILON ||
  b.x + b.width <= a.x + EPSILON ||
  a.y + a.height <= b.y + EPSILON ||
  b.y + b.height <= a.y + EPSILON;

const frameOf = ({ look }: MenuItem): (typeof FRAME)[keyof typeof FRAME] => {
  if (look !== 'locked' && look !== 'card' && look !== 'selected' && look !== 'worn') throw new Error(look);
  return FRAME[look];
};

const expectClear = (cell: MenuItem, icon: IconSpec): void => {
  const nearest = Math.min(...drawn(icon).map((p) => depth(p, cell.rect, frameOf(cell))));
  expect(nearest, `${cell.id} ${icon.kind}`).toBeGreaterThanOrEqual(MARGIN - EPSILON);
};

const earned = (...ids: string[]): Progress => ({ ...freshProgress(), rewards: ids.map((id) => `skin:${id}`) });
const WORN: readonly Progress[] = [
  freshProgress(),
  { ...earned('cap', 'hoodie', 'ponytail'), look: { head: 'cap', top: 'hoodie', hair: 'ponytail' } },
];

describe.each(SCREENS)('marks on the look cards on $name', ({ size, safe }) => {
  const cardsOf = (tab: (typeof LOOK_TABS)[number]): { item: MenuItem; picture: Rect; label: Rect }[] =>
    WORN.flatMap((progress) => {
      const layout = lookLayout(size, safe, { tab, colours: HAIR_COLOURS.length });
      return menuView({ screen: 'look', tab, page: 0 }, WORLDS, progress, size, safe)
        .base.items.filter((i) => i.id.startsWith('skin:'))
        .map((item, i) => {
          const card = layout.cards[i];
          if (!card) throw new Error(`no card for ${item.id}`);
          return { item, picture: card.picture, label: card.label };
        });
    });

  it.each(LOOK_TABS)(`keep ${String(MARGIN)} dp from the frame on the %s tab`, (tab) => {
    for (const { item } of cardsOf(tab)) for (const icon of item.icons) expectClear(item, icon);
  });

  it.each(LOOK_TABS)('stand the same distance from the left and the right edge on the %s tab', (tab) => {
    for (const { item } of cardsOf(tab)) {
      if (item.icons.length === 0) continue;
      const { inset } = frameOf(item);
      const left = item.rect.x + inset;
      const right = item.rect.x + item.rect.width - inset;
      const of = (kind: IconSpec['kind']): Point[] => item.icons.filter((i) => i.kind === kind).flatMap(drawn);
      const [lock, stars, badge] = [of('lock'), of('star'), of('worn')];
      if (lock.length > 0) expect(bounds(lock).x - left, item.id).toBeCloseTo(MARGIN, 1);
      for (const points of [stars, badge].filter((p) => p.length > 0)) {
        const box = bounds(points);
        expect(right - box.x - box.width, item.id).toBeCloseTo(MARGIN, 1);
      }
    }
  });

  it.each(LOOK_TABS)('never lie on the picture or the name on the %s tab', (tab) => {
    for (const { item, picture, label } of cardsOf(tab))
      for (const icon of item.icons) {
        const box = bounds(drawn(icon));
        expect(apart(box, picture), `${item.id} ${icon.kind} picture`).toBe(true);
        expect(apart(box, label), `${item.id} ${icon.kind} label`).toBe(true);
      }
  });
});

// no hairstyle is a trophy yet, so the row of stars is checked on the layout itself
describe.each(SCREENS.filter(({ size }) => size.width === 844))('trophy stars in a row on $name', ({ size, safe }) => {
  it('keep the same margins and stay off the picture, the name and the padlock', () => {
    for (const { rect, marks, trophy, picture, label } of lookLayout(size, safe, {
      tab: 'hair',
      colours: HAIR_COLOURS.length,
    }).cards) {
      expect(marks).toBe('row');
      const stars = trophy.at.flatMap((at) => drawn({ kind: 'star', filled: true, radius: trophy.radius, at }));
      const lock = drawn({
        kind: 'lock',
        at: { x: rect.x + LOCK_AT.x, y: rect.y + LOCK_AT.y },
        scale: LOCK_SCALE,
      });
      const box = bounds(stars);
      expect(Math.min(...stars.map((p) => depth(p, rect, FRAME.locked)))).toBeGreaterThanOrEqual(MARGIN - EPSILON);
      expect(rect.x + rect.width - FRAME.locked.inset - box.x - box.width).toBeCloseTo(MARGIN, 1);
      for (const other of [picture, label, bounds(lock)]) expect(apart(box, other)).toBe(true);
    }
  });
});

const [TEST_LEVEL] = TEST_WORLD.levels;
if (!TEST_LEVEL) throw new Error('no test level');
const REWARDED: WorldDef = {
  ...TEST_WORLD,
  levels: Array.from({ length: 10 }, (_, i) => ({
    ...TEST_LEVEL,
    id: `t${String(i + 1)}`,
    ...(i === 2 && { reward: { kind: 'skin' as const, id: 'cap', when: 'complete' as const } }),
    ...(i === 9 && { reward: { kind: 'skin' as const, id: 'crown', when: 'threeStars' as const } }),
  })),
};
const OPENED: Progress = {
  ...freshProgress(),
  levels: Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [`t${String(i + 1)}`, { stars: 1, bestScore: 100, attempts: 1 }]),
  ),
};

describe.each(SCREENS)('gift on the level cards on $name', ({ size, safe }) => {
  const gifted = [freshProgress(), OPENED].flatMap((progress) =>
    menuView({ screen: 'levelSelect', worldId: 'tw' }, [REWARDED], progress, size, safe).base.items.filter((i) =>
      i.icons.some((icon) => icon.kind === 'gift'),
    ),
  );
  const marks = (cell: MenuItem): { gift: IconSpec[]; rest: IconSpec[] } => {
    const top = (icon: IconSpec): boolean =>
      icon.kind === 'gift' || (icon.kind === 'star' && icon.at.y < cell.rect.y + cell.rect.height / 2);
    return { gift: cell.icons.filter(top), rest: cell.icons.filter((i) => !top(i)) };
  };

  it(`keeps it and its star ${String(MARGIN)} dp from the frame`, () => {
    expect(gifted).toHaveLength(4);
    for (const cell of gifted) for (const icon of marks(cell).gift) expectClear(cell, icon);
  });

  it('keeps the gift and its star apart', () => {
    const pairs = gifted.map((cell) => marks(cell).gift).filter((gift) => gift.length > 1);
    expect(pairs).toHaveLength(2);
    for (const [star, gift] of pairs) {
      if (!star || !gift) throw new Error('expected a star and a gift');
      expect(apart(bounds(drawn(star)), bounds(drawn(gift)))).toBe(true);
    }
  });

  it('keeps it clear of the number, the padlock and the stars', () => {
    for (const cell of gifted) {
      const number = cell.texts[0];
      if (!number) throw new Error('no number');
      const width = DIGIT.width * number.size * number.text.length;
      const height = (DIGIT.above + DIGIT.below) * number.size;
      const digits = { x: number.at.x - width / 2, y: number.at.y - DIGIT.above * number.size, width, height };
      const { gift, rest } = marks(cell);
      for (const icon of gift) {
        const box = bounds(drawn(icon));
        expect(apart(box, digits), `${cell.id} ${icon.kind} number`).toBe(true);
        for (const other of rest)
          expect(apart(box, bounds(drawn(other))), `${cell.id} ${icon.kind} ${other.kind}`).toBe(true);
      }
    }
  });
});

it('draws a padlock the way the level cards reckon it', () => {
  const { height, shackle, stroke, corner, width } = UI.lock;
  const box = bounds(drawn({ kind: 'lock', at: { x: 0, y: 0 } }));
  expect(box).toEqual({
    x: -width / 2,
    y: -(height / 2 + shackle + stroke / 2),
    width,
    height: height / 2 + shackle + stroke / 2 + height - corner,
  });
});
