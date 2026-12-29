import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, type Progress } from '../../core';
import { setLocale } from '../locale';
import type { MenuItem, MenuView } from '../ui/types';
import { MIN_TARGET } from './layout';
import type { MenuState } from './menuFlow';
import { activeLayer, layerTexts, menuView } from './menuView';
import type { PriceState } from './shop';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  { size: { width: 640, height: 360 }, safe: none },
  { size: { width: 568, height: 320 }, safe: { top: 0, right: 59, bottom: 21, left: 59 } },
  { size: { width: 844, height: 390 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
] as const;
const PRICES = { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' };
const READY: PriceState = { status: 'ready', prices: PRICES };

const keysState = (prices: PriceState = READY, extra: { busy?: boolean } = {}): MenuState => ({
  screen: 'keys',
  prices,
  busy: extra.busy ?? false,
});

const viewOf = (
  state: MenuState,
  progress: Progress = freshProgress(),
  screen: (typeof SCREENS)[number] = SCREENS[0],
): MenuView => menuView(state, WORLDS, progress, screen.size, screen.safe, undefined, '1.1.0');

const item = (view: MenuView, id: string): MenuItem => {
  const found = view.base.items.find((i) => i.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const texts = (view: MenuView): string[] => layerTexts(view.base).map(({ text }) => text);

afterEach(() => {
  setLocale('pl');
});

describe('keys view', () => {
  it('shows the title, the counter, the lead, what is left and the notes', () => {
    const view = viewOf(keysState(), { ...freshProgress(), packs: ['keys_1'] });
    expect(texts(view)).toEqual(
      expect.arrayContaining([
        'Klucze',
        '1',
        '1 klucz = 1 dowolna rzecz do wyglądu.',
        'Do odblokowania zostało: 9',
        '*\u00a0Oprócz trofeów za 3\u00a0gwiazdki. Każdy pakiet kupujesz raz. Bez abonamentu. Płatności i zwroty obsługuje Google Play.',
      ]),
    );
    expect(item(view, 'total').icons[0]?.kind).toBe('key');
  });

  it('shows the counter with a zero, and no counter for the owner of every item', () => {
    expect(item(viewOf(keysState()), 'total').texts[0]?.text).toBe('0');
    const owner = viewOf(keysState(), { ...freshProgress(), packs: ['keys_all'] });
    expect(owner.base.items.some((i) => i.id === 'total')).toBe(false);
  });

  it('sells each pack at the price Play sent, and nothing else', () => {
    const view = viewOf(keysState());
    for (const [id, price] of Object.entries(PRICES)) {
      const button = item(view, `buy:${id}`);
      expect(button.look).toBe('selected');
      expect(button.event).toEqual({ type: 'buy', packId: id });
      expect(button.texts.map(({ text }) => text)).toEqual([price]);
    }
  });

  it('marks a pack that is owned as such and does not sell it again', () => {
    const view = viewOf(keysState(), { ...freshProgress(), packs: ['keys_1'] });
    expect(item(view, 'buy:keys_1')).toMatchObject({
      look: 'off',
      texts: [expect.objectContaining({ text: 'Kupione' })],
    });
    expect(item(view, 'buy:keys_1').event).toBeUndefined();
    expect(item(view, 'buy:keys_3').event).toBeDefined();
  });

  it('gives the reason on a card that cannot be bought, in place of a button', () => {
    const refunded = viewOf(keysState(), { ...freshProgress(), keyUnlocked: ['skin:cap'] });
    expect(texts(refunded)).toContain('Niedostępne po zwrocie: klucze zostały już użyte.');
    expect(refunded.base.items.some((i) => i.id === 'buy:keys_1')).toBe(false);
    expect(item(refunded, 'buy:keys_all').event).toBeDefined();
    const covered = viewOf(keysState(), {
      ...freshProgress(),
      packs: ['keys_1', 'keys_3'],
      rewards: ['skin:cap', 'skin:hoodie', 'skin:ponytail', 'skin:explorer-hat', 'skin:pompom-hat'],
    });
    expect(texts(covered)).toContain('Masz już klucze na wszystkie pozostałe rzeczy.');
    expect(item(covered, 'pack:keys_all').look).toBe('locked');
  });

  it('says the player has everything when nothing is left to unlock', () => {
    const rewards = [
      'skin:cap',
      'skin:hoodie',
      'skin:ponytail',
      'skin:explorer-hat',
      'skin:pompom-hat',
      'skin:emo',
      'skin:bald',
      'skin:propeller-cap',
      'skin:hawaiian-shirt',
    ];
    const view = viewOf(keysState(), { ...freshProgress(), rewards });
    expect(texts(view).filter((text) => text === 'Masz już wszystkie rzeczy.')).toHaveLength(3);
    expect(texts(view)).toContain('Do odblokowania zostało: 0');
  });

  it('keeps a card without a price inactive and says why, whether the prices load, are partial or are gone', () => {
    const cases = [
      [{ status: 'loading' }, '…'],
      [{ status: 'unavailable' }, 'Brak ceny'],
      [{ status: 'ready', prices: { keys_3: '9,99 zł' } }, 'Brak ceny'],
    ] as const;
    for (const [prices, label] of cases) {
      const view = viewOf(keysState(prices));
      expect(item(view, 'buy:keys_1')).toMatchObject({
        look: 'off',
        texts: [expect.objectContaining({ text: label })],
      });
      expect(item(view, 'buy:keys_1').event).toBeUndefined();
    }
    const partial = viewOf(keysState({ status: 'ready', prices: { keys_3: '9,99 zł' } }));
    expect(item(partial, 'buy:keys_3').event).toBeDefined();
  });

  it('never shows an empty button, in either language', () => {
    for (const locale of ['pl', 'en'] as const) {
      setLocale(locale);
      const states = [
        keysState({ status: 'loading' }),
        keysState({ status: 'unavailable' }),
        keysState({ status: 'ready', prices: { keys_3: '9,99 zł' } }),
        keysState(READY, { busy: true }),
      ];
      for (const state of states)
        for (const progress of [freshProgress(), { ...freshProgress(), packs: ['keys_1'] }])
          for (const { id, texts: shown } of viewOf(state, progress).base.items)
            if (id.startsWith('buy:') || id === 'restore' || id === 'retry')
              expect(shown.map(({ text }) => text).join(''), `${locale} ${id}`).not.toBe('');
    }
  });

  it('opens the notes with the footnote star, glued to its sentence, and keeps 3 stars together', () => {
    const notes = (): string => texts(viewOf(keysState())).find((text) => text.startsWith('*')) ?? '';
    expect(notes()).toMatch(/^\*\u00a0Oprócz trofeów za 3\u00a0gwiazdki\. /);
    setLocale('en');
    expect(notes()).toBe(
      '*\u00a0Except 3\u2011star trophies. Each pack is a one-time purchase. No subscription. Payments and refunds are handled by Google Play.',
    );
  });

  it('says the prices are loading and keeps Restore usable', () => {
    const view = viewOf(keysState({ status: 'loading' }));
    expect(texts(view)).toContain('Ładowanie cen…');
    expect(item(view, 'restore').event).toEqual({ type: 'restore' });
    expect(view.base.items.some((i) => i.id === 'retry')).toBe(false);
  });

  it('tells the prices are unavailable and offers to try again, with Restore still usable', () => {
    const view = viewOf(keysState({ status: 'unavailable' }));
    expect(texts(view)).toContain('Ceny są niedostępne. Sprawdź połączenie.');
    expect(item(view, 'retry').event).toEqual({ type: 'retryPrices' });
    expect(item(view, 'restore').event).toEqual({ type: 'restore' });
  });

  it('shuts every buy and restore button while an operation is under way', () => {
    const view = viewOf(keysState(READY, { busy: true }));
    for (const id of ['buy:keys_1', 'buy:keys_3', 'buy:keys_all', 'restore'])
      expect(item(view, id).event).toBeUndefined();
    const offline = viewOf(keysState({ status: 'unavailable' }, { busy: true }));
    expect(item(offline, 'retry').event).toBeUndefined();
  });

  it('shows the message of the last operation before the state of the prices', () => {
    const state = { ...keysState(READY), message: 'keys.pending' } as MenuState;
    expect(texts(viewOf(state))).toContain(
      'Płatność czeka na potwierdzenie. Pakiet pojawi się, gdy Google Play ją zatwierdzi.',
    );
  });

  it('is in English when the game is', () => {
    setLocale('en');
    const view = viewOf(keysState(), { ...freshProgress(), packs: ['keys_1'] });
    expect(texts(view)).toEqual(
      expect.arrayContaining(['Keys', '1 key unlocks any 1 item.', 'Items left to unlock: 9', '3 keys', 'All items*']),
    );
    expect(item(view, 'restore').texts[0]?.text).toBe('Restore purchases');
  });

  it('never promises no ads', () => {
    for (const locale of ['pl', 'en'] as const) {
      setLocale(locale);
      expect(texts(viewOf(keysState())).join(' ')).not.toMatch(/reklam|\bads?\b/i);
    }
  });

  it.each(SCREENS)('keeps every button as big as a touch target on $size.width x $size.height', (screen) => {
    for (const state of [keysState(), keysState({ status: 'unavailable' }), keysState(READY, { busy: true })]) {
      const view = viewOf(state, freshProgress(), screen);
      for (const { id, rect, event } of view.base.items) {
        if (event && id !== 'back') expect(rect.height, id).toBeGreaterThanOrEqual(MIN_TARGET);
      }
    }
  });

  it('flushes the counter with the right edge of the panel', () => {
    for (const screen of SCREENS) {
      const view = viewOf(keysState(), { ...freshProgress(), packs: ['keys_1'] }, screen);
      const total = item(view, 'total').rect;
      const panel = item(view, 'panel').rect;
      expect(total.x + total.width).toBeCloseTo(panel.x + panel.width, 6);
    }
  });
});

describe('prices outside the keys screen', () => {
  const MONEY = /\d[.,]\d{2}|zł|€|\$|CHF|₹/;
  // a new screen without an entry here fails to compile, so it cannot slip past the check
  const OTHER_SCREENS = {
    home: [{ screen: 'home' }],
    worldMap: [{ screen: 'worldMap', page: 0 }],
    levelSelect: [{ screen: 'levelSelect', worldId: 'w1' }],
    level: [{ screen: 'level', ref: { worldId: 'w1', levelIndex: 0 } }],
    settings: [
      { screen: 'settings', confirmingReset: false },
      { screen: 'settings', confirmingReset: true },
    ],
    look: [
      { screen: 'look', tab: 'head', page: 0 },
      { screen: 'look', tab: 'top', page: 0 },
      { screen: 'look', tab: 'hair', page: 0 },
      { screen: 'look', tab: 'head', page: 0, unlocking: 'cap' },
    ],
    gate: [{ screen: 'gate', digits: '19' }],
    adults: [{ screen: 'adults' }],
    keys: [],
    about: [{ screen: 'about' }],
    privacy: [{ screen: 'privacy' }],
    licences: [{ screen: 'licences' }],
  } as const satisfies Record<MenuState['screen'], readonly MenuState[]>;

  it('puts a price on no screen and in no dialog but the keys screen', () => {
    const progresses = [freshProgress(), { ...freshProgress(), packs: ['keys_1', 'keys_3'] }];
    for (const locale of ['pl', 'en'] as const) {
      setLocale(locale);
      for (const state of Object.values(OTHER_SCREENS).flat())
        for (const progress of progresses)
          for (const screen of SCREENS) {
            const view = viewOf(state, progress, screen);
            const shown = [view.base, ...(view.dialog ? [view.dialog] : [])].flatMap((layer) => layerTexts(layer));
            for (const { text } of shown) expect(text, `${state.screen} ${text}`).not.toMatch(MONEY);
          }
    }
  });

  it('puts the prices on the keys screen and on no other once they are loaded', () => {
    const shown = layerTexts(activeLayer(viewOf(keysState()))).map(({ text }) => text);
    expect(shown.filter((text) => MONEY.test(text)).sort()).toEqual(Object.values(PRICES).sort());
  });
});

describe('keys view art', () => {
  it('draws one key on the first card and three whole keys on the second, none on the card of every item', () => {
    const view = viewOf(keysState());
    expect(item(view, 'pack:keys_1').icons).toHaveLength(1);
    expect(item(view, 'pack:keys_3').icons).toHaveLength(3);
    expect(item(view, 'pack:keys_3').icons.every((icon) => icon.kind === 'key')).toBe(true);
    expect(item(view, 'pack:keys_all').icons).toHaveLength(0);
  });

  it('shows a cap, a hoodie and a ponytail on the card of every item, none of them tappable', () => {
    const view = viewOf(keysState());
    const samples = view.base.items.filter((i) => i.id.startsWith('picture:keys_all:'));
    expect(samples.map((i) => i.picture?.kind)).toEqual(['head', 'top', 'hair']);
    expect(samples.map((i) => [i.picture?.look.head, i.picture?.look.top, i.picture?.look.hair])).toEqual([
      ['cap', 'tshirt', 'short'],
      ['helmet', 'hoodie', 'short'],
      ['none', 'tshirt', 'ponytail'],
    ]);
    expect(samples.every((i) => i.event === undefined && i.picture?.muted === false)).toBe(true);
    expect(new Set(view.base.items.map((i) => i.id)).size).toBe(view.base.items.length);
  });

  it('drops the pictures together with the keys on a screen too short for art', () => {
    for (const screen of SCREENS) {
      const view = viewOf(keysState(), freshProgress(), screen);
      const art = item(view, 'pack:keys_1').icons.length > 0;
      expect(
        view.base.items.some((i) => i.id.startsWith('picture:')),
        screen.size.width.toString(),
      ).toBe(art);
    }
  });
});
