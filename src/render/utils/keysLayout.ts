import type { Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { MIN_TARGET, type HeaderLayout, type Rect } from './layout';
import { keyExtent } from '../ui/keyShape';
import { panelLayout } from './settingsLayout';
import { UI } from '../theme';
import type { Size } from './view';

const LINE_HEIGHT = 1.35;
// a card line is at most this many em wide for the longest name ("Wszystkie rzeczy*"), measured in Nunito 900
const LONGEST_NAME_EM = 8.9;
const NAME_MARGIN = 16;
// a button's lip hangs this far under it, so what stands below needs at least this and a little more
const BELOW = UI.lip + 2;
// the room kept between the lip of a card or a button and what stands next to it
const APART = 8;
const CLEAR = UI.lip + APART;
const CARD = { top: 3, bottom: BELOW, gap: 1, icons: 40, minIcons: 34 } as const;
// "Restore purchases" in Nunito 900 is this many em wide; a text wraps within its box less 12 dp on each side
const LONGEST_LABEL_EM = 8.9;
const LABEL_ROOM = 28;
const NARROW_BUTTON = 104;
// the message beside the buttons needs this much to stay within two lines
const MIN_MESSAGE = 200;
const COUNT = 3;
const NOTE_LINES = 2;

interface Spec {
  readonly pad: number;
  readonly side: number;
  readonly gap: number;
  readonly cardGap: number;
  readonly lead: number;
  readonly left: number;
  readonly name: number;
  readonly reason: number;
  readonly note: number;
  readonly message: number;
  readonly button: number;
}

const SPEC = {
  roomy: {
    pad: 10,
    side: 12,
    gap: 6,
    cardGap: 8,
    lead: 17,
    left: 14,
    name: 17,
    reason: 13,
    note: 13,
    message: 14,
    button: 16,
  },
  tight: {
    pad: 2,
    side: 8,
    gap: 0,
    cardGap: 6,
    lead: 16,
    left: 13,
    name: 14,
    reason: 12,
    note: 11,
    message: 12,
    button: 14,
  },
} as const satisfies Record<string, Spec>;

export interface KeyCardLayout {
  readonly rect: Rect;
  /** The room for the keys' drawing, when the card is tall enough for it. */
  readonly art?: Rect;
  readonly name: Rect;
  readonly nameSize: number;
  /** Where the price or the word Owned stands, or, on a card that cannot be bought, the reason. */
  readonly lower: Rect;
  readonly button: Rect;
}

export interface KeysLayout {
  readonly header: HeaderLayout;
  readonly panel: Rect;
  readonly density: keyof typeof SPEC;
  readonly sizes: Spec;
  readonly lead: Rect;
  readonly left: Rect;
  readonly cards: readonly KeyCardLayout[];
  /** The room of the message line; it ends before the buttons beside it. */
  readonly message: Rect;
  readonly retry: Rect;
  readonly restore: Rect;
  readonly notes: Rect;
  readonly noteLines: number;
}

const rowHeight = (size: number, lines = 1): number => size * LINE_HEIGHT * lines;

const cardWidthOf = (spec: Spec, width: number): number => (width - 2 * spec.side - (COUNT - 1) * spec.cardGap) / COUNT;

const nameSizeOf = (spec: Spec, width: number): number =>
  Math.min(spec.name, Math.floor((cardWidthOf(spec, width) - NAME_MARGIN) / LONGEST_NAME_EM));

const specHeights = (spec: Spec, width: number): { readonly fixed: number; readonly card: number } => ({
  fixed:
    spec.pad +
    rowHeight(spec.lead) +
    rowHeight(spec.left) +
    spec.gap +
    CLEAR +
    MIN_TARGET +
    CLEAR +
    rowHeight(spec.note, NOTE_LINES) +
    spec.pad,
  card: CARD.top + rowHeight(nameSizeOf(spec, width)) + CARD.gap + MIN_TARGET + CARD.bottom,
});

export const keysLayout = (screen: Size, safeArea: Insets, withRetry: boolean): KeysLayout => {
  const base = panelLayout(screen, safeArea);
  const { panel: room } = base;
  const roomy = specHeights(SPEC.roomy, room.width);
  const density = room.height >= roomy.fixed + roomy.card + CARD.minIcons ? 'roomy' : 'tight';
  const spec: Spec = SPEC[density];
  const { fixed, card: cardBase } = specHeights(spec, room.width);
  const cardHeight = Math.min(room.height - fixed, cardBase + CARD.icons);
  const height = fixed + cardHeight;
  const panel = { ...room, height };
  const right = panel.x + panel.width;
  // the counter ends where the panel does, not at the screen's safe edge
  const total = { ...base.header.total, x: right - base.header.total.width };
  const header = {
    ...base.header,
    total,
    title: { ...base.header.title, width: total.x - 8 - base.header.title.x },
  };
  const row = (y: number, h: number): Rect => ({ x: panel.x, y, width: panel.width, height: h });
  const lead = row(panel.y + spec.pad, rowHeight(spec.lead));
  const left = row(lead.y + lead.height, rowHeight(spec.left));
  const cardsTop = left.y + left.height + spec.gap;
  const cardWidth = cardWidthOf(spec, panel.width);
  const nameSize = nameSizeOf(spec, panel.width);
  const extra = cardHeight - cardBase;
  const iconsHeight = extra >= CARD.minIcons ? Math.min(extra, CARD.icons) : 0;
  const cards = Array.from({ length: COUNT }, (_, i): KeyCardLayout => {
    const rect = {
      x: panel.x + spec.side + i * (cardWidth + spec.cardGap),
      y: cardsTop,
      width: cardWidth,
      height: cardHeight,
    };
    const artTop = rect.y + CARD.top;
    const nameTop = artTop + iconsHeight;
    const nameHeight = rowHeight(nameSize);
    const lowerTop = nameTop + nameHeight + CARD.gap;
    const button = {
      x: rect.x + 8,
      y: rect.y + cardHeight - CARD.bottom - MIN_TARGET,
      width: cardWidth - 16,
      height: MIN_TARGET,
    };
    return {
      rect,
      ...(iconsHeight > 0 && { art: { x: rect.x, y: artTop, width: cardWidth, height: iconsHeight } }),
      name: { x: rect.x, y: nameTop, width: cardWidth, height: nameHeight },
      nameSize,
      lower: {
        x: rect.x + 8,
        y: lowerTop,
        width: cardWidth - 16,
        height: rect.y + cardHeight - CARD.bottom - lowerTop,
      },
      button,
    };
  });
  const statusTop = cardsTop + cardHeight + CLEAR;
  const wide = Math.ceil(spec.button * LONGEST_LABEL_EM) + LABEL_ROOM;
  const messageWith = (buttonWidth: number): number => panel.width - spec.side - 2 * buttonWidth - 2 * spec.cardGap;
  const buttonWidth = messageWith(wide) >= MIN_MESSAGE ? wide : NARROW_BUTTON;
  const restore = { x: right - spec.side - buttonWidth, y: statusTop, width: buttonWidth, height: MIN_TARGET };
  const retry = { ...restore, x: restore.x - spec.cardGap - buttonWidth };
  const messageEnd = (withRetry ? retry.x : restore.x) - spec.cardGap;
  return {
    header,
    panel,
    density,
    sizes: spec,
    lead,
    left,
    cards,
    message: { x: panel.x, y: statusTop, width: messageEnd - panel.x, height: MIN_TARGET },
    retry,
    restore,
    notes: row(statusTop + MIN_TARGET + CLEAR, rowHeight(spec.note, NOTE_LINES)),
    noteLines: NOTE_LINES,
  };
};

export interface KeyArt {
  readonly at: Point;
  readonly scale: number;
}

const KEY_GAP = 6;
const ART_MARGIN = 4;

/** Whole keys side by side, nothing overlapped; they shrink when the room is short. */
export const keyArtAt = (art: Rect, count: number): KeyArt[] => {
  const full = keyExtent();
  const scale = Math.min(
    1,
    (art.height - 2 * ART_MARGIN) / (full.up + full.down),
    (art.width - 2 * ART_MARGIN - (count - 1) * KEY_GAP) / (count * (full.left + full.right)),
  );
  const { left, right, up, down } = keyExtent(scale);
  const pitch = left + right + KEY_GAP;
  const start = art.x + (art.width - (count * (left + right) + (count - 1) * KEY_GAP)) / 2 + left;
  const y = art.y + (art.height - up - down) / 2 + up;
  return Array.from({ length: count }, (_, i) => ({ at: { x: start + i * pitch, y }, scale }));
};

const PICTURE_GAP = 6;
const PICTURE_MARGIN = 2;

/** Square room for `count` pictures of things to wear, side by side inside the art. */
export const pictureArtAt = (art: Rect, count: number): Rect[] => {
  const side = Math.min(art.height - 2 * PICTURE_MARGIN, (art.width - (count - 1) * PICTURE_GAP) / count);
  const left = art.x + (art.width - (count * side + (count - 1) * PICTURE_GAP)) / 2;
  return Array.from({ length: count }, (_, i) => ({
    x: left + i * (side + PICTURE_GAP),
    y: art.y + (art.height - side) / 2,
    width: side,
    height: side,
  }));
};
