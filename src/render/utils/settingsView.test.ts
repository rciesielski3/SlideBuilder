import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { setLocale, type Locale } from '../locale';
import { TEST_WORLD } from '../testFixtures';
import { UI } from '../theme';
import { centre } from '../ui/items';
import type { MenuItem, MenuView } from '../ui/types';
import { MIN_TARGET, type Rect } from './layout';
import type { MenuEvent, MenuState } from './menuFlow';
import { activeLayer, layerTexts, menuView, tapEvent } from './menuView';
import { createNavigator, type Navigator } from './navigator';
import type { Size } from './view';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  { name: '640x360', size: { width: 640, height: 360 }, safe: none },
  { name: '640x360 notched', size: { width: 640, height: 360 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
  { name: '568x320 notched', size: { width: 568, height: 320 }, safe: { top: 0, right: 59, bottom: 21, left: 59 } },
  { name: '844x390', size: { width: 844, height: 390 }, safe: none },
  { name: '844x390 notched', size: { width: 844, height: 390 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
] as const;
const OTHER_SIZES = [
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 863, height: 360 },
  { width: 915, height: 412 },
  { width: 2400, height: 1080 },
  { width: 568, height: 320 },
];
const INSETS = [
  none,
  { top: 24, right: 0, bottom: 16, left: 48 },
  { top: 0, right: 59, bottom: 21, left: 59 },
  { top: 24, right: 48, bottom: 0, left: 0 },
];
const TAP_SCREENS = [
  ...SCREENS,
  ...[...OTHER_SIZES, { width: 640, height: 360 }, { width: 844, height: 390 }].flatMap((size) =>
    INSETS.map((safe) => ({ name: `${String(size.width)}x${String(size.height)}`, size, safe })),
  ),
];
const SETTINGS: MenuState = { screen: 'settings', confirmingReset: false };
const ASKING: MenuState = { screen: 'settings', confirmingReset: true };
const STATES: readonly MenuState[] = [
  SETTINGS,
  ASKING,
  { screen: 'about' },
  { screen: 'privacy' },
  { screen: 'licences' },
];

const starred = (stars: readonly (0 | 1 | 2 | 3)[]): Progress => ({
  ...freshProgress(),
  levels: Object.fromEntries(stars.map((s, i) => [`t${String(i + 1)}`, { stars: s, bestScore: 1, attempts: 1 }])),
});

const viewOf = (
  state: MenuState,
  { size, safe }: { readonly size: Size; readonly safe: typeof none } = SCREENS[0],
  progress = freshProgress(),
): MenuView => menuView(state, [TEST_WORLD], progress, size, safe, undefined, '1.2.3');

const texts = (view: MenuView): string[] => layerTexts(activeLayer(view)).map(({ text }) => text);
const find = (view: MenuView, id: string): MenuItem => {
  const item = activeLayer(view).items.find((i) => i.id === id);
  if (!item) throw new Error(`no ${id}`);
  return item;
};

afterEach(() => {
  setLocale('pl');
});

describe('settings view', () => {
  it('fades the reset and leaves it untappable while there is nothing to clear', () => {
    const reset = find(viewOf(SETTINGS), 'reset');
    expect(reset.look).toBe('faded');
    expect(reset.event).toBeUndefined();
    expect(texts(viewOf(SETTINGS))).toContain('Wyzeruj postęp');
  });

  it('offers only the language, the about screen and the reset', () => {
    const view = viewOf(SETTINGS, SCREENS[0], starred([1]));
    const tappable = view.base.items.filter((i) => i.event).map((i) => i.id);
    expect(tappable).toEqual(['back', 'language:0', 'language:1', 'about', 'reset']);
    expect(view.base.items.some((i) => i.id === 'total')).toBe(false);
    expect(texts(view)).toEqual(['Wersja 1.2.3', 'Ustawienia', 'Język', 'PL', 'EN', 'O grze', 'Wyzeruj postęp']);
    expect(view.dialog).toBeUndefined();
  });

  it.each([
    ['pl', 'language:0'],
    ['en', 'language:1'],
  ] as const)('marks %s as the chosen language', (locale, id) => {
    setLocale(locale);
    const chosen = viewOf(SETTINGS).base.items.filter((i) => i.look === 'chosen');
    expect(chosen.map((i) => i.id)).toEqual([id]);
  });

  it('gives a tap on a language to its button, not to the row under it', () => {
    const view = viewOf(SETTINGS);
    expect(tapEvent(view, centre(find(view, 'language:0').rect))).toEqual({ type: 'language', locale: 'pl' });
    expect(tapEvent(view, centre(find(view, 'language:1').rect))).toEqual({ type: 'language', locale: 'en' });
  });
});

describe('reset question', () => {
  it('puts the deleting button on the left, the safe one on the right, and blocks the screen under it', () => {
    const view = viewOf(ASKING);
    const confirm = find(view, 'reset:confirm');
    const keep = find(view, 'reset:cancel');
    expect([confirm.look, keep.look]).toEqual(['danger', 'selected']);
    expect([confirm.event, keep.event]).toEqual([{ type: 'reset' }, { type: 'back' }]);
    expect(confirm.rect.x).toBeLessThan(keep.rect.x);
    const back = view.base.items.find((i) => i.id === 'back');
    expect(back && tapEvent(view, centre(back.rect))).toBeUndefined();
  });

  it.each<[Locale, readonly (0 | 1 | 2 | 3)[], string]>([
    ['pl', [], 'Stracisz 0 gwiazdek i wszystkie rekordy.'],
    ['pl', [1], 'Stracisz 1 gwiazdkę i wszystkie rekordy.'],
    ['pl', [3, 1], 'Stracisz 4 gwiazdki i wszystkie rekordy.'],
    ['pl', [3, 2], 'Stracisz 5 gwiazdek i wszystkie rekordy.'],
    ['en', [1], 'You will lose 1 star and all your bests.'],
    ['en', [3, 2], 'You will lose 5 stars and all your bests.'],
  ])('counts the real stars in %s for %j', (locale, stars, expected) => {
    setLocale(locale);
    expect(texts(viewOf(ASKING, SCREENS[0], starred(stars)))).toContain(expected);
  });
});

describe('a double tap on the reset button', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it.each(TAP_SCREENS)('cannot reach the deleting button on $name with insets $safe', (screen) => {
    const opener = find(viewOf(SETTINGS, screen), 'reset').rect;
    const confirm = find(viewOf(ASKING, screen), 'reset:confirm').rect;
    expect(overlap(opener, confirm)).toBe(false);
  });
});

describe('every control on the way to the settings and on their screens', () => {
  const settings: MenuEvent[] = [{ type: 'settings' }];
  const about: MenuEvent[] = [...settings, { type: 'about' }];
  const paths: readonly (readonly [string, readonly MenuEvent[]])[] = [
    ['home', []],
    ['settings', settings],
    ['reset question', [...settings, { type: 'askReset' }]],
    ['about', about],
    ['privacy', [...about, { type: 'page', page: 'privacy' }]],
    ['licences', [...about, { type: 'page', page: 'licences' }]],
  ];

  const navigatorAt = (path: readonly MenuEvent[]): Navigator => {
    const nav = createNavigator({
      worlds: [TEST_WORLD],
      progress: freshProgress(),
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: vi.fn(),
    });
    for (const event of path) nav.dispatch(event);
    return nav;
  };

  it.each(paths)('does something on %s', (_name, path) => {
    const events = activeLayer(viewOf(navigatorAt(path).state())).items.flatMap(({ event }) => (event ? [event] : []));
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expect(navigatorAt(path).dispatch(event), JSON.stringify(event)).toBe(true);
  });
});

describe('about view', () => {
  it('shows the game, its version and the copyright, and only the two texts can be opened', () => {
    const view = viewOf({ screen: 'about' });
    expect(texts(view)).toEqual(
      expect.arrayContaining(['Slide Builder', 'Wersja 1.2.3', '© 2026 Adateo Rafał Ciesielski']),
    );
    expect(view.base.items.filter((i) => i.event).map((i) => i.id)).toEqual(['back', 'privacy', 'licences']);
    expect(find(view, 'privacy').event).toEqual({ type: 'page', page: 'privacy' });
    expect(find(view, 'licences').event).toEqual({ type: 'page', page: 'licences' });
  });
});

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width + 0.001 &&
  inner.y + inner.height <= outer.y + outer.height + 0.001;

describe.each(SCREENS)('settings screens on $name', (screen) => {
  const { size, safe } = screen;
  const free = {
    x: safe.left,
    y: safe.top,
    width: size.width - safe.left - safe.right,
    height: size.height - safe.top - safe.bottom - UI.lip,
  };

  it.each(STATES)('keep every item inside the safe area and big enough to tap: %j', (state) => {
    const view = viewOf(state, screen);
    for (const { id, rect, event } of [...view.base.items, ...(view.dialog?.items ?? [])]) {
      expect(inside(rect, free), id).toBe(true);
      if (event) expect(Math.min(rect.width, rect.height), id).toBeGreaterThanOrEqual(MIN_TARGET);
    }
  });

  it.each(STATES)('keep the panel clear of the header and everything else in it: %j', (state) => {
    const { base, page } = viewOf(state, screen);
    const panel = base.items.find((i) => i.id === 'panel');
    const back = base.items.find((i) => i.id === 'back');
    if (!panel || !back) throw new Error('no panel');
    expect(panel.rect.y).toBeGreaterThanOrEqual(back.rect.y + back.rect.height + UI.lip);
    const content = base.items.slice(base.items.indexOf(panel) + 1).map((i) => i.rect);
    for (const rect of [...content, ...base.texts.map((spec) => spec.box), ...(page ? [page] : [])])
      expect(inside(rect, panel.rect)).toBe(true);
  });

  it('keeps the lines beside the app icon apart from it and from each other', () => {
    const { base } = viewOf({ screen: 'about' }, screen);
    const icon = base.items.find((i) => i.appIcon)?.appIcon;
    if (!icon) throw new Error('no app icon');
    let bottom = icon.y + icon.height;
    for (const { at, size: fontSize, maxLines } of base.texts) {
      const half = (fontSize * maxLines * 1.2) / 2;
      expect(at.y - half).toBeGreaterThanOrEqual(bottom);
      bottom = at.y + half;
    }
  });
});
