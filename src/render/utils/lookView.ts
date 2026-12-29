import { CATALOGUE, HAIR_COLOURS, type Skin, type SkinCatalogue } from '../../content/skins';
import {
  keysAvailable,
  ownsSkin,
  resolveLook,
  skinSource,
  unlockSkin,
  ALL_KEYS_PACK,
  type Look,
  type Progress,
  type SkinSource,
  type WorldDef,
} from '../../core';
import type { Insets } from '../../platform/safeArea';
import { getLocale } from '../locale';
import { STRINGS } from '../strings';
import { PALETTE, TEXT_SIZE } from '../theme';
import { alignedLeft, buttonItem, centred, leftAligned, rowBox, withinCentre } from '../ui/items';
import { pagerLayer, screenHeader } from '../ui/screen';
import type { IconSpec, MenuItem, MenuLayer, PictureSpec, TextSpec } from '../ui/types';
import { t, type UiKey } from '../uiStrings';
import {
  BADGE_AT,
  LOCK_AT,
  LOCK_SCALE,
  lookLayout,
  LOOK_CARDS,
  LOOK_TABS,
  unlockLayout,
  UNLOCK_STAR_RADIUS,
  type CardLayout,
  type LookLayout,
  type LookTab,
  type UnlockLayout,
} from './lookLayout';
import { iconLabel, type Rect } from './layout';
import { clampLookPage, lookPageCount, shownSkins } from './lookPages';
import type { Size } from './view';

const LABEL_INSET = 8;

const nameOf = (skin: Skin): string => skin.name[getLocale()];

export const pictureLook = (look: Look, tab: LookTab, id: string): Look => {
  switch (tab) {
    case 'head':
      return { ...look, head: id };
    case 'top':
      return { ...look, top: id };
    case 'hair':
      return { ...look, head: 'none', hair: id };
  }
};

const label = (
  text: string,
  { rect, label: zone, labelSize, labelLines }: CardLayout,
  colour: number,
): MenuItem['texts'][number] => {
  const at = { x: rect.x + rect.width / 2, y: zone.y + zone.height / 2 };
  return {
    ...centred(text, labelSize, rowBox(rect.x, rect.width, at.y, labelSize, labelLines), at, colour, labelLines),
    wrapWidth: rect.width - 2 * LABEL_INSET,
  };
};

const panelItem = (id: string, rect: Rect, picture?: PictureSpec): MenuItem => ({
  id,
  rect,
  look: 'card',
  ...(picture && { picture }),
  texts: [],
  icons: [],
});

const whereOf = (source: SkinSource | undefined, worlds: readonly WorldDef[]): string | undefined => {
  const world = worlds.find((w) => w.id === source?.worldId);
  return source && world ? `${STRINGS.worldName(world)} ${String(source.levelIndex + 1)}` : undefined;
};

const lockedCard = (skin: Skin, card: CardLayout, worlds: readonly WorldDef[]): Pick<MenuItem, 'texts' | 'icons'> => {
  const { rect } = card;
  const source = skinSource(worlds, skin.id);
  const where = whereOf(source, worlds) ?? nameOf(skin);
  const { radius, at } = card.trophy;
  const stars: IconSpec[] = source?.threeStars ? at.map((p) => ({ kind: 'star', filled: true, radius, at: p })) : [];
  return {
    texts: [label(where, card, PALETTE.muted)],
    icons: [{ kind: 'lock', at: { x: rect.x + LOCK_AT.x, y: rect.y + LOCK_AT.y }, scale: LOCK_SCALE }, ...stars],
  };
};

const skinCard = (
  skin: Skin,
  card: CardLayout,
  tab: LookTab,
  look: Look,
  progress: Progress,
  worlds: readonly WorldDef[],
  catalogue: SkinCatalogue,
): MenuItem => {
  const owned = ownsSkin(progress, catalogue, skin.id);
  const worn = look[tab] === skin.id;
  const picture: PictureSpec = { rect: card.picture, kind: tab, look: pictureLook(look, tab, skin.id), muted: !owned };
  const base = { id: `skin:${skin.id}`, rect: card.rect, picture };
  if (!owned) {
    return { ...base, look: 'locked', event: { type: 'locked', id: skin.id }, ...lockedCard(skin, card, worlds) };
  }
  const texts = [label(nameOf(skin), card, PALETTE.ink)];
  if (worn) {
    const badge: IconSpec = {
      kind: 'worn',
      at: { x: card.rect.x + card.rect.width - BADGE_AT.x, y: card.rect.y + BADGE_AT.y },
    };
    return { ...base, look: 'worn', texts, icons: [badge] };
  }
  return { ...base, look: 'card', event: { type: 'wear', id: skin.id }, texts, icons: [] };
};

const swatchItems = (layout: LookLayout, look: Look): MenuItem[] => {
  const bald = look.hair === 'bald';
  const { swatches, swatchRadius, swatchRing } = layout;
  const colourCard = layout.colourCard ? [panelItem('colours', layout.colourCard)] : [];
  return [
    ...colourCard,
    ...HAIR_COLOURS.flatMap((colour, i): MenuItem[] => {
      const swatch = swatches[i];
      if (!swatch) return [];
      return [
        {
          id: `colour:${colour.id}`,
          rect: swatch.touch,
          look: 'bare',
          ...(!bald && { event: { type: 'wearColour', colour: colour.id } as const }),
          texts: [],
          icons: [
            {
              kind: 'swatch',
              at: swatch.at,
              colour: colour.hex,
              radius: swatchRadius,
              ring: swatchRing,
              chosen: !bald && look.hairColor === colour.id,
              faded: bald,
            },
          ],
        },
      ];
    }),
  ];
};

export interface LookParts {
  readonly layout: LookLayout;
  /** The page shown, from 0, and how many there are. */
  readonly page: number;
  readonly pages: number;
  /** Everything that stays put when the page turns, and is under the cards. */
  readonly chrome: MenuLayer;
  /** What stays put and lies over the cards: the colours, which a swipe does not carry along. */
  readonly fixed: MenuLayer;
  /** The cards of one page, of any page. */
  readonly cardsOf: (page: number) => MenuLayer;
}

export const lookParts = (
  tab: LookTab,
  page: number,
  screen: Size,
  safe: Insets,
  progress: Progress,
  worlds: readonly WorldDef[],
  catalogue: SkinCatalogue = CATALOGUE,
): LookParts => {
  const skins = shownSkins(catalogue, worlds, tab);
  const pages = lookPageCount(skins.length, tab);
  const layout = lookLayout(screen, safe, { tab, colours: HAIR_COLOURS.length, pages });
  const look = resolveLook(progress, catalogue, worlds);
  const keys = keysAvailable(progress);
  const counter = keys > 0 && !progress.packs.includes(ALL_KEYS_PACK) ? String(keys) : undefined;
  const head = screenHeader(layout.header, t('look'), counter, 'key');
  const current = clampLookPage(page, skins.length, tab);
  const pager = layout.pager && pagerLayer(layout.pager, current, (to) => ({ type: 'lookPage', page: to }));
  const tabs = LOOK_TABS.map((id, i): MenuItem => {
    const rect = layout.tabs[i] ?? layout.panel;
    const on = id === tab;
    return {
      id: `tab:${id}`,
      rect,
      look: on ? 'chosen' : 'segment',
      ...(!on && { event: { type: 'lookTab', tab: id } as const }),
      texts: [withinCentre(t(`look.${id}` satisfies UiKey), 17, rect, on ? PALETTE.surface : PALETTE.ink)],
      icons: [],
    };
  });
  return {
    layout,
    page: current,
    pages,
    chrome: {
      ...head,
      items: [
        ...head.items,
        ...(pager?.items ?? []),
        panelItem('preview', layout.preview, { rect: layout.picture, kind: 'scene', look, muted: false }),
        panelItem('panel', layout.panel),
        ...tabs,
      ],
      texts: [],
      icons: pager?.icons ?? [],
      wash: true,
    },
    fixed: { items: tab === 'hair' ? swatchItems(layout, look) : [], texts: [], icons: [] },
    cardsOf: (at): MenuLayer => {
      const first = clampLookPage(at, skins.length, tab) * LOOK_CARDS[tab];
      const items = skins.slice(first, first + LOOK_CARDS[tab]).flatMap((skin, i) => {
        const card = layout.cards[i];
        return card ? [skinCard(skin, card, tab, look, progress, worlds, catalogue)] : [];
      });
      return { items, texts: [], icons: [] };
    },
  };
};

export const lookView = (...args: Parameters<typeof lookParts>): MenuLayer => {
  const { chrome, fixed, cardsOf, page } = lookParts(...args);
  return { ...chrome, items: [...chrome.items, ...cardsOf(page).items, ...fixed.items] };
};

const LINE_SIZE = TEXT_SIZE.label;
const KEY_LABEL_CHAR = 10;
const NBSP = '\u00a0';

export const unlockDialog = (
  id: string,
  screen: Size,
  safe: Insets,
  progress: Progress,
  worlds: readonly WorldDef[],
  catalogue: SkinCatalogue = CATALOGUE,
): MenuLayer | undefined => {
  const skin = catalogue.skins.find((s) => s.id === id);
  if (!skin || ownsSkin(progress, catalogue, id)) return undefined;
  const withKey = unlockSkin(progress, catalogue, worlds, id) !== undefined;
  const layout = unlockLayout(screen, safe, withKey);
  const { card, level, key } = layout;
  const source = skinSource(worlds, id);
  // Phaser breaks only at plain spaces, so the world name and the number never part
  const where = (whereOf(source, worlds) ?? '').replaceAll(' ', NBSP);
  const line = (text: string, { at, width }: UnlockLayout['level']): TextSpec => ({
    ...alignedLeft(leftAligned(text, LINE_SIZE, rowBox(at.x, width, at.y, LINE_SIZE, 2), 0)),
    maxLines: 2,
  });
  const [close = card, use = card] = layout.buttons;
  const useText = t('unlock.use', { n: keysAvailable(progress) });
  const placed = iconLabel({ ...use, y: use.y + use.height / 2 }, useText.length * KEY_LABEL_CHAR);
  const buttons: MenuItem[] = withKey
    ? [
        buttonItem('unlock:later', close, { type: 'back' }, [withinCentre(t('reward.later'), LINE_SIZE, close)]),
        {
          ...buttonItem(
            'unlock:use',
            use,
            { type: 'useKey' },
            [{ ...withinCentre(useText, LINE_SIZE, use, PALETTE.goIcon), at: placed.label }],
            placed.icon ? [{ kind: 'key', at: placed.icon }] : [],
          ),
          look: 'selected',
        },
      ]
    : [
        {
          ...buttonItem('unlock:ok', close, { type: 'back' }, [withinCentre('OK', LINE_SIZE, close, PALETTE.goIcon)]),
          look: 'selected',
        },
      ];
  const picture: PictureSpec = {
    rect: layout.picture,
    kind: skin.slot,
    look: pictureLook(resolveLook(progress, catalogue, worlds), skin.slot, id),
    muted: false,
  };
  return {
    dialog: card,
    items: [{ id: 'unlock:disc', rect: layout.disc, look: 'disc', picture, texts: [], icons: [] }, ...buttons],
    texts: [
      centred(nameOf(skin), TEXT_SIZE.heading, card, layout.title),
      line(t(source?.threeStars ? 'unlock.stars' : 'unlock.level', { where }), level),
      ...(withKey ? [line(t('unlock.orKey'), key)] : []),
    ],
    icons: [
      { kind: 'star', filled: true, radius: UNLOCK_STAR_RADIUS, at: level.icon },
      ...(withKey ? [{ kind: 'key' as const, at: key.icon }] : []),
    ],
  };
};
