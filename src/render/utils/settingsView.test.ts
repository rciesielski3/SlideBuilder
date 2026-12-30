import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { setLocale, type Locale } from '../locale';
import { fakePurchases, TEST_WORLD } from '../testFixtures';
import { UI } from '../theme';
import { centre } from '../ui/items';
import type { MenuItem, MenuView } from '../ui/types';
import { MIN_TARGET, type Rect } from './layout';
import type { AudioSettings } from './settingsView';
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
  { width: 320, height: 640 },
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
  { screen: 'gate', digits: '19' },
  { screen: 'gate', digits: '1987' },
  { screen: 'adults' },
];

const starred = (stars: readonly (0 | 1 | 2 | 3)[]): Progress => ({
  ...freshProgress(),
  levels: Object.fromEntries(stars.map((s, i) => [`t${String(i + 1)}`, { stars: s, bestScore: 1, attempts: 1 }])),
});

const AUDIO = { sound: true, vibration: false };

const viewOf = (
  state: MenuState,
  { size, safe }: { readonly size: Size; readonly safe: typeof none } = SCREENS[0],
  progress = freshProgress(),
  audio?: AudioSettings,
): MenuView => menuView(state, [TEST_WORLD], progress, size, safe, undefined, '1.2.3', undefined, audio);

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

  it('offers only the language, the about screen, the grown-ups gate and the reset', () => {
    const view = viewOf(SETTINGS, SCREENS[0], starred([1]));
    const tappable = view.base.items.filter((i) => i.event).map((i) => i.id);
    expect(tappable).toEqual(['back', 'language:0', 'language:1', 'about', 'adults', 'reset']);
    expect(view.base.items.some((i) => i.id === 'total')).toBe(false);
    expect(texts(view)).toEqual([
      'Wersja 1.2.3',
      'Ustawienia',
      'Język',
      'PL',
      'EN',
      'O grze',
      'Dla dorosłych',
      'Wyzeruj postęp',
    ]);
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
    ['gate', [...settings, { type: 'gate' }, { type: 'digit', digit: '1' }]],
  ];

  const navigatorAt = (path: readonly MenuEvent[]): Navigator => {
    const nav = createNavigator({
      worlds: [TEST_WORLD],
      progress: freshProgress(),
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: vi.fn(),
      openLink: vi.fn(),
      year: () => 2026,
      purchases: fakePurchases().purchases,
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

describe('gate view', () => {
  const gate = (digits: string, screen = SCREENS[0]): MenuView => viewOf({ screen: 'gate', digits }, screen);
  const keyEvents = (view: MenuView): (MenuEvent | undefined)[] =>
    activeLayer(view)
      .items.filter((i) => i.id.startsWith('key:'))
      .map((i) => i.event);

  it('stands over the settings and answers to its own keys, the close button and nothing else', () => {
    const view = gate('');
    expect(view.dialog).toBeDefined();
    expect(
      activeLayer(view)
        .items.filter((i) => i.event)
        .map((i) => i.id),
    ).toEqual(['close', ...['1', '2', '3', '4', '5', 'erase', '6', '7', '8', '9', '0'].map((id) => `key:${id}`)]);
    const behind = view.base.items.find((i) => i.id === 'adults');
    expect(behind && tapEvent(view, centre(behind.rect))).toBeUndefined();
  });

  it('asks for the year in the language of the game and shows what was typed', () => {
    expect(texts(gate('19'))).toEqual(expect.arrayContaining(['Dla dorosłych', 'Wpisz swój rok urodzenia', '1', '9']));
    setLocale('en');
    expect(texts(gate(''))).toEqual(expect.arrayContaining(['For Grown-Ups', 'Enter your year of birth']));
  });

  it('marks the field the next digit goes into', () => {
    const looks = (digits: string): string[] =>
      activeLayer(gate(digits))
        .items.filter((i) => i.id.startsWith('year:'))
        .map((i) => i.look);
    expect(looks('')).toEqual(['worn', 'segment', 'segment', 'segment']);
    expect(looks('19')).toEqual(['segment', 'segment', 'worn', 'segment']);
    expect(looks('1987')).toEqual(['segment', 'segment', 'segment', 'segment']);
  });

  it('keeps OK faded and untappable until there are four digits', () => {
    const ok = (digits: string): MenuItem => find(gate(digits), 'key:ok');
    expect(ok('198').look).toBe('off');
    expect(ok('198').event).toBeUndefined();
    expect(ok('1987').look).toBe('selected');
    expect(ok('1987').event).toEqual({ type: 'submit' });
  });

  it('types the digit a key shows', () => {
    expect(keyEvents(gate('')).slice(0, 5)).toEqual(
      ['1', '2', '3', '4', '5'].map((digit) => ({ type: 'digit', digit })),
    );
  });

  it('says nothing about a wrong year: the flow closes the window and no text names it', () => {
    const nav = createNavigator({
      worlds: [TEST_WORLD],
      progress: freshProgress(),
      show: vi.fn(),
      pickLanguage: vi.fn(),
      saveProgress: vi.fn(),
      openLink: vi.fn(),
      year: () => 2026,
      purchases: fakePurchases().purchases,
    });
    for (const event of [{ type: 'settings' }, { type: 'gate' }] as const) nav.dispatch(event);
    for (const digit of '2020') nav.dispatch({ type: 'digit', digit });
    nav.dispatch({ type: 'submit' });
    const view = viewOf(nav.state());
    expect(view.dialog).toBeUndefined();
    expect(texts(view).join(' ')).not.toMatch(/rok|year|błęd|wrong|spróbuj|try/i);
  });
});

describe('grown-ups view', () => {
  it('has the keys row first, then two rows with the address written out that open only those two addresses', () => {
    const view = viewOf({ screen: 'adults' });
    expect(view.base.items.filter((i) => i.event).map((i) => [i.id, i.event])).toEqual([
      ['back', { type: 'back' }],
      ['keys', { type: 'keys' }],
      ['contact', { type: 'open', link: 'contact' }],
      ['privacy', { type: 'open', link: 'privacy' }],
    ]);
    expect(texts(view)).toEqual([
      'Dla dorosłych',
      'Klucze',
      'Napisz do nas',
      'rciesielski.dev/contact',
      'Polityka prywatności w internecie',
      'rciesielski.dev/privacy-policy',
    ]);
  });

  it('shows no price and no rating row', () => {
    expect(texts(viewOf({ screen: 'adults' })).join(' ')).not.toMatch(/zł|oceń|rate/i);
  });

  it('is in English when the game is', () => {
    setLocale('en');
    expect(texts(viewOf({ screen: 'adults' }))).toEqual(
      expect.arrayContaining(['For Grown-Ups', 'Contact us', 'Privacy policy online']),
    );
  });
});

describe('sound and vibration switches', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const ROWS = ['language', 'sound', 'vibration', 'about', 'adults', 'reset'];

  it('are absent while the flag is off: no row, no text, the same rows as before', () => {
    const view = viewOf(SETTINGS, SCREENS[0], starred([1]));
    expect(view.base.items.map((i) => i.id)).toEqual([
      'back',
      'title',
      'panel',
      'language',
      'language:0',
      'language:1',
      'about',
      'adults',
      'reset',
    ]);
    expect(texts(view)).not.toContain('Dźwięki');
    expect(texts(view)).not.toContain('Wibracje');
  });

  it.each([
    {
      size: { width: 832, height: 384 },
      rects: {
        panel: { x: 56, y: 66, width: 720, height: 220 },
        language: { x: 72, y: 82, width: 336, height: 56 },
        about: { x: 424, y: 82, width: 336, height: 56 },
        adults: { x: 72, y: 146, width: 336, height: 56 },
        reset: { x: 424, y: 218, width: 336, height: 48 },
      },
    },
    {
      size: { width: 568, height: 320 },
      rects: {
        panel: { x: 16, y: 66, width: 536, height: 220 },
        language: { x: 32, y: 82, width: 244, height: 56 },
        about: { x: 292, y: 82, width: 244, height: 56 },
        adults: { x: 32, y: 146, width: 244, height: 56 },
        reset: { x: 292, y: 218, width: 244, height: 48 },
      },
    },
    {
      size: { width: 390, height: 844 },
      rects: {
        panel: { x: 16, y: 66, width: 358, height: 284 },
        language: { x: 32, y: 82, width: 326, height: 56 },
        about: { x: 32, y: 146, width: 326, height: 56 },
        adults: { x: 32, y: 210, width: 326, height: 56 },
        reset: { x: 203, y: 282, width: 155, height: 48 },
      },
    },
  ])(
    'keep the rows exactly where the release has them at $size.width x $size.height when the flag is off',
    ({ size, rects }) => {
      const view = viewOf(SETTINGS, { size, safe: none });
      for (const [id, rect] of Object.entries(rects)) expect(find(view, id).rect, id).toEqual(rect);
    },
  );

  it('show a row each, between the language and the about screen, with the switch as it is set', () => {
    const view = viewOf(SETTINGS, SCREENS[0], freshProgress(), AUDIO);
    expect(view.base.items.map((i) => i.id)).toEqual([
      'back',
      'title',
      'panel',
      'language',
      'language:0',
      'language:1',
      'sound',
      'vibration',
      'about',
      'adults',
      'reset',
    ]);
    expect(texts(view)).toEqual(expect.arrayContaining(['Dźwięki', 'Wibracje']));
    expect(find(view, 'sound').icons).toEqual([expect.objectContaining({ kind: 'switch', on: true })]);
    expect(find(view, 'vibration').icons).toEqual([expect.objectContaining({ kind: 'switch', on: false })]);
    expect(find(view, 'sound').event).toEqual({ type: 'toggle', setting: 'sound' });
    expect(find(view, 'vibration').event).toEqual({ type: 'toggle', setting: 'vibration' });
  });

  it('are named in English when the game is', () => {
    setLocale('en');
    expect(texts(viewOf(SETTINGS, SCREENS[0], freshProgress(), AUDIO))).toEqual(
      expect.arrayContaining(['Sounds', 'Vibration']),
    );
  });

  describe.each(['pl', 'en'] as const)('in %s', (locale) => {
    it.each(TAP_SCREENS)('fit $name with insets $safe without overlap', ({ size, safe, name }) => {
      setLocale(locale);
      const screen = { size, safe, name };
      {
        const view = viewOf(SETTINGS, screen, starred([1]), AUDIO);
        const panel = find(view, 'panel').rect;
        const free = {
          x: safe.left,
          y: safe.top,
          width: size.width - safe.left - safe.right,
          height: size.height - safe.top - safe.bottom - UI.lip,
        };
        const rows = ROWS.map((id) => find(view, id).rect);
        for (const [i, rect] of rows.entries()) {
          expect(inside(rect, panel), ROWS[i]).toBe(true);
          expect(inside(rect, free), ROWS[i]).toBe(true);
          expect(Math.min(rect.width, rect.height), ROWS[i]).toBeGreaterThanOrEqual(MIN_TARGET);
          for (const other of rows.slice(i + 1)) expect(overlap(rect, other), ROWS[i]).toBe(false);
        }
        for (const text of view.base.texts) expect(inside(text.box, panel)).toBe(true);
      }
    });
  });

  it.each([
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
    { width: 2400, height: 1080 },
  ])('lay out the language across the panel and the other rows two to a line on $width x $height', (size) => {
    const view = viewOf(SETTINGS, { size, safe: none }, freshProgress(), AUDIO);
    const [language, sound, vibration, about, adults] = ['language', 'sound', 'vibration', 'about', 'adults'].map(
      (id) => find(view, id).rect,
    );
    if (!language || !sound || !vibration || !about || !adults) throw new Error('missing row');
    expect(language.width).toBeCloseTo(sound.width * 2 + 16);
    expect(sound.x).toBe(language.x);
    expect(vibration.x).toBeGreaterThan(sound.x);
    expect(about.x).toBe(sound.x);
    expect(adults.x).toBe(vibration.x);
    expect(vibration.y).toBe(sound.y);
    expect(adults.y).toBe(about.y);
    expect(sound.y).toBeGreaterThan(language.y);
    expect(about.y).toBeGreaterThan(sound.y);
  });

  it('give a tap on a row to its own switch', () => {
    const view = viewOf(SETTINGS, SCREENS[0], freshProgress(), AUDIO);
    expect(tapEvent(view, centre(find(view, 'sound').rect))).toEqual({ type: 'toggle', setting: 'sound' });
    expect(tapEvent(view, centre(find(view, 'vibration').rect))).toEqual({ type: 'toggle', setting: 'vibration' });
  });
});
