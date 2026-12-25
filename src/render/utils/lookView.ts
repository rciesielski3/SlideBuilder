import { CATALOGUE, HAIR_COLOURS, SKINS, skinsOf, type Skin } from '../../content/skins';
import {
  keysAvailable,
  ownsSkin,
  resolveLook,
  skinSource,
  unlockSkin,
  visibleSkins,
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
import { screenHeader } from '../ui/screen';
import type { IconSpec, MenuItem, MenuLayer, PictureSpec, TextSpec } from '../ui/types';
import { t, type UiKey } from '../uiStrings';
import {
  lookLayout,
  LOOK_TABS,
  unlockLayout,
  UNLOCK_STAR_RADIUS,
  type CardLayout,
  type LookLayout,
  type LookTab,
  type UnlockLayout,
} from './lookLayout';
import { iconLabel, type Rect } from './layout';
import type { Size } from './view';

const LABEL_INSET = 8;
const LOCK = { x: 12, scale: 0.7, columnY: 17, rowY: 13 } as const;
// the stars of a trophy stand one above the other down the right edge, or side by side in the top row
const GOLD_STAR = { radius: 6, pitch: 13, x: 12, y: 13 } as const;
const BADGE = { x: 13, y: 13 } as const;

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
  const stars: IconSpec[] = source?.threeStars
    ? [0, 1, 2].map((i) => ({
        kind: 'star',
        filled: true,
        radius: GOLD_STAR.radius,
        at:
          card.marks === 'row'
            ? { x: rect.x + rect.width - GOLD_STAR.x - (2 - i) * GOLD_STAR.pitch, y: rect.y + GOLD_STAR.y }
            : { x: rect.x + rect.width - GOLD_STAR.x, y: rect.y + GOLD_STAR.y + i * GOLD_STAR.pitch },
      }))
    : [];
  const lockY = card.marks === 'row' ? LOCK.rowY : LOCK.columnY;
  return {
    texts: [label(where, card, PALETTE.muted)],
    icons: [{ kind: 'lock', at: { x: rect.x + LOCK.x, y: rect.y + lockY }, scale: LOCK.scale }, ...stars],
  };
};

const skinCard = (
  skin: Skin,
  card: CardLayout,
  tab: LookTab,
  look: Look,
  progress: Progress,
  worlds: readonly WorldDef[],
): MenuItem => {
  const owned = ownsSkin(progress, CATALOGUE, skin.id);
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
      at: { x: card.rect.x + card.rect.width - BADGE.x, y: card.rect.y + BADGE.y },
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

export const lookView = (
  tab: LookTab,
  screen: Size,
  safe: Insets,
  progress: Progress,
  worlds: readonly WorldDef[],
): MenuLayer => {
  const layout = lookLayout(screen, safe, tab, HAIR_COLOURS.length);
  const look = resolveLook(progress, CATALOGUE, worlds);
  const shown = new Set(visibleSkins(CATALOGUE, worlds).map((s) => s.id));
  const skins = skinsOf(tab).filter((s) => shown.has(s.id));
  const keys = keysAvailable(progress);
  const counter = keys > 0 && !progress.packs.includes(ALL_KEYS_PACK) ? String(keys) : undefined;
  const head = screenHeader(layout.header, t('look'), counter, 'key');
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
  const cards = skins.flatMap((skin, i) => {
    const card = layout.cards[i];
    return card ? [skinCard(skin, card, tab, look, progress, worlds)] : [];
  });
  return {
    ...head,
    items: [
      ...head.items,
      panelItem('preview', layout.preview, { rect: layout.picture, kind: 'scene', look, muted: false }),
      panelItem('panel', layout.panel),
      ...tabs,
      ...cards,
      ...(tab === 'hair' ? swatchItems(layout, look) : []),
    ],
    texts: [],
    icons: [],
    wash: true,
  };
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
): MenuLayer | undefined => {
  const skin = SKINS.find((s) => s.id === id);
  if (!skin || ownsSkin(progress, CATALOGUE, id)) return undefined;
  const withKey = unlockSkin(progress, CATALOGUE, worlds, id) !== undefined;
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
    look: pictureLook(resolveLook(progress, CATALOGUE, worlds), skin.slot, id),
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
