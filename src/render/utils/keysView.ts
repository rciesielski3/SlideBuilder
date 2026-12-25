import { CATALOGUE } from '../../content/skins';
import {
  ALL_KEYS_PACK,
  DEFAULT_LOOK,
  keysAvailable,
  packOffers,
  type OfferedPackId,
  type PackOffer,
  type Progress,
  type WorldDef,
} from '../../core';
import type { Insets } from '../../platform/safeArea';
import { PALETTE, TEXT_SIZE } from '../theme';
import { alignedLeft, buttonItem, centred, leftAligned, rowBox, withinCentre } from '../ui/items';
import { screenHeader } from '../ui/screen';
import type { IconSpec, MenuItem, MenuLayer, TextSpec } from '../ui/types';
import { t, type UiKey } from '../uiStrings';
import type { Rect } from './layout';
import { pictureLook } from './lookView';
import { keyArtAt, keysLayout, pictureArtAt, type KeyCardLayout } from './keysLayout';
import type { MenuState } from './menuFlow';
import type { Size } from './view';

type KeysState = Extract<MenuState, { screen: 'keys' }>;

const PACKS: readonly (readonly [OfferedPackId, number])[] = [
  ['keys_1', 1],
  ['keys_3', 3],
  [ALL_KEYS_PACK, 0],
];
// the card of every item shows one thing of each kind from the Look screen
const SAMPLES = [
  ['head', 'cap'],
  ['top', 'hoodie'],
  ['hair', 'ponytail'],
] as const;
// a long price from Play (a currency with large amounts) takes a smaller size instead of a wider button
const PRICE = { em: 0.56, room: 20 } as const;

// the e2e text check asks for room above and below a text
const boxed = (rect: Rect): Rect => ({ ...rect, y: rect.y - 5, height: rect.height + 10 });

const noteText = (): string => [t('keys.note.trophies'), t('keys.note.once'), t('keys.note.google')].join(' ');

const messageOf = (state: KeysState): UiKey | undefined => {
  if (state.message) return state.message;
  if (state.prices.status === 'loading') return 'keys.loading';
  return state.prices.status === 'unavailable' ? 'keys.noPrices' : undefined;
};

const card = (
  id: OfferedPackId,
  keys: number,
  offer: PackOffer,
  layout: KeyCardLayout,
  state: KeysState,
  size: { readonly reason: number; readonly button: number },
): MenuItem[] => {
  const { rect, art, name, nameSize, lower, button } = layout;
  const blocked = offer.state === 'blocked';
  const title = centred(
    t(`keys.pack.${id}` satisfies UiKey),
    nameSize,
    rowBox(rect.x, rect.width, name.y + name.height / 2, nameSize),
    {
      x: rect.x + rect.width / 2,
      y: name.y + name.height / 2,
    },
  );
  const face: MenuItem = {
    id: `pack:${id}`,
    rect,
    look: blocked ? 'locked' : 'card',
    texts: [title],
    icons:
      art && !blocked && keys > 0
        ? keyArtAt(art, keys).map(({ at, scale }): IconSpec => ({ kind: 'key', at, scale }))
        : [],
  };
  const samples: MenuItem[] =
    art && !blocked && keys === 0
      ? pictureArtAt(art, SAMPLES.length).flatMap((rect, i) => {
          const sample = SAMPLES[i];
          if (!sample) return [];
          const [kind, skin] = sample;
          return [
            {
              id: `picture:${id}:${skin}`,
              rect,
              look: 'bare',
              picture: { rect, kind, look: pictureLook(DEFAULT_LOOK, kind, skin), muted: false },
              texts: [],
              icons: [],
            },
          ];
        })
      : [];
  if (offer.state === 'blocked') {
    const middle = { x: lower.x + lower.width / 2, y: lower.y + lower.height / 2 };
    const reason = centred(
      t(`keys.reason.${offer.reason}` satisfies UiKey),
      size.reason,
      rowBox(rect.x, rect.width, middle.y, size.reason, 3),
      middle,
      PALETTE.muted,
      3,
    );
    return [{ ...face, texts: [title, { ...reason, wrapWidth: lower.width }] }];
  }
  const label = (text: string, colour: number): TextSpec =>
    withinCentre(
      text,
      Math.min(TEXT_SIZE.label, Math.floor((button.width - PRICE.room) / (PRICE.em * text.length))),
      button,
      colour,
    );
  if (offer.state === 'owned') {
    return [
      face,
      ...samples,
      { id: `buy:${id}`, rect: button, look: 'off', texts: [label(t('keys.owned'), PALETTE.muted)], icons: [] },
    ];
  }
  const price = state.prices.status === 'ready' ? state.prices.prices[id] : undefined;
  if (price === undefined) {
    const missing = t(state.prices.status === 'loading' ? 'keys.priceLoading' : 'keys.noPrice');
    return [
      face,
      ...samples,
      { id: `buy:${id}`, rect: button, look: 'off', texts: [label(missing, PALETTE.muted)], icons: [] },
    ];
  }
  const text = label(price, PALETTE.goIcon);
  if (state.busy) {
    return [
      face,
      ...samples,
      { id: `buy:${id}`, rect: button, look: 'off', texts: [{ ...text, colour: PALETTE.muted }], icons: [] },
    ];
  }
  return [
    face,
    ...samples,
    { ...buttonItem(`buy:${id}`, button, { type: 'buy', packId: id }, [text]), look: 'selected' },
  ];
};

const textButton = (
  id: string,
  rect: Rect,
  text: string,
  size: number,
  event: MenuItem['event'] | undefined,
): MenuItem => {
  const label: TextSpec = { ...withinCentre(text, size, rect), maxLines: 2 };
  return event
    ? buttonItem(id, rect, event, [label])
    : { id, rect, look: 'off', texts: [{ ...label, colour: PALETTE.muted }], icons: [] };
};

export const keysView = (
  state: KeysState,
  progress: Progress,
  worlds: readonly WorldDef[],
  screen: Size,
  safe: Insets,
): MenuLayer => {
  const unavailable = state.prices.status === 'unavailable';
  const layout = keysLayout(screen, safe, unavailable);
  const { sizes, panel } = layout;
  const { offers, itemsLeft } = packOffers(progress, CATALOGUE, worlds);
  const owner = progress.packs.includes(ALL_KEYS_PACK);
  const head = screenHeader(layout.header, t('keys'), owner ? undefined : String(keysAvailable(progress)), 'key');
  const line = (text: string, rect: Rect, size: number, colour?: number): TextSpec =>
    centred(
      text,
      size,
      rowBox(rect.x, rect.width, rect.y + rect.height / 2, size),
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      colour,
    );
  const cards = PACKS.flatMap(([id, keys], i) => {
    const placed = layout.cards[i];
    return placed ? card(id, keys, offers[id], placed, state, sizes) : [];
  });
  const message = messageOf(state);
  const messageBox = layout.message;
  const messageText: TextSpec[] = message
    ? [
        alignedLeft({
          ...leftAligned(t(message), sizes.message, messageBox, sizes.side, PALETTE.ink),
          maxLines: 2,
        }),
      ]
    : [];
  const notes = alignedLeft({
    ...leftAligned(noteText(), sizes.note, boxed(layout.notes), sizes.side, PALETTE.muted),
    maxLines: layout.noteLines,
  });
  return {
    items: [
      ...head.items,
      { id: 'panel', rect: panel, look: 'card', texts: [], icons: [] },
      ...cards,
      textButton(
        'restore',
        layout.restore,
        t('keys.restore'),
        sizes.button,
        state.busy ? undefined : { type: 'restore' },
      ),
      ...(unavailable
        ? [
            textButton(
              'retry',
              layout.retry,
              t('keys.retry'),
              sizes.button,
              state.busy ? undefined : { type: 'retryPrices' },
            ),
          ]
        : []),
    ],
    texts: [
      line(t('keys.lead'), layout.lead, sizes.lead),
      line(t('keys.left', { n: itemsLeft }), layout.left, sizes.left, PALETTE.muted),
      ...messageText,
      notes,
    ],
    icons: [],
    wash: true,
  };
};
