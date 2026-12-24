import type { Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import { floored, headerLayout, MIN_TARGET, type HeaderLayout, type Rect } from './layout';
import type { Size } from './view';

export const LOOK_TABS = ['head', 'top', 'hair'] as const;
export type LookTab = (typeof LOOK_TABS)[number];

const SIDE = 16;
const TOP_GAP = 4;
const PANEL_GAP = 14;
const PREVIEW_WIDTH = { roomy: 236, compact: { share: 0.26, min: 110, max: 158 } } as const;
// a screen this wide has room for the bigger preview
const ROOMY_WIDTH = 700;
const PAD = 12;
const GAP = 8;
const PAD_COMPACT = 8;
const GAP_COMPACT = 6;
const TAB = { roomy: 48, compact: 40, margin: 4 } as const;
// below this height of the panel the tabs and the cards give up some of theirs
const TALL_PANEL = 260;
const PICTURE_INSET = 8;
const CARD_PAD = 4;
const LABEL_BOTTOM = 6;
// the lock, the stars and the badge stand in these columns, so the drawing never lies under them
export const MARK_COLUMN = 24;
// a tall, narrow card gives the marks a row of their own, so the drawing takes the whole width below it
export const MARK_ROW = 24;
const SWATCH = { radius: 21, ring: 30, touch: 60, pitch: 76 } as const;
export const LABEL_SIZE = { roomy: 13, compact: 11 } as const;
// a card this wide holds the longest name on one line, so the picture gets the room of the second
const ONE_LINE_CARD = 150;
const LINE_HEIGHT = 1.35;

const THREE_BY_TWO = { columns: 3, rows: 2 } as const;
// the five hairstyles fit one row only where the cards stay wide enough for their names
const HAIR_ROW = { columns: 5, rows: 1 } as const;

export interface CardLayout {
  readonly rect: Rect;
  readonly picture: Rect;
  /** The room for a name, which can take two lines. */
  readonly label: Rect;
  readonly labelSize: number;
  readonly labelLines: 1 | 2;
  readonly marks: 'columns' | 'row';
}

export interface LookLayout {
  readonly header: HeaderLayout;
  readonly preview: Rect;
  readonly picture: Rect;
  readonly panel: Rect;
  readonly tabs: readonly Rect[];
  readonly cards: readonly CardLayout[];
  /** On a narrow screen the colours share a card with the hairstyles instead of a row of their own. */
  readonly colourCard?: Rect;
  readonly swatches: readonly { readonly at: Point; readonly touch: Rect }[];
  readonly swatchRadius: number;
  readonly swatchRing: number;
}

const touchAround = (at: Point, width: number, height: number): Rect => ({
  x: at.x - width / 2,
  y: at.y - height / 2,
  width,
  height,
});

const swatchLine = (panel: Rect, bottom: number, count: number): LookLayout['swatches'] => {
  const pitch = Math.min(SWATCH.pitch, (panel.width - 2 * PAD) / count);
  return Array.from({ length: count }, (_, i) => {
    const at = { x: panel.x + panel.width / 2 + (i - (count - 1) / 2) * pitch, y: bottom - SWATCH.ring };
    return { at, touch: touchAround(at, SWATCH.touch, SWATCH.touch) };
  });
};

// two by two inside one card; each colour takes a quarter of it, widened to the smallest touch target where the card is small
const swatchCells = (card: Rect, count: number): LookLayout['swatches'] =>
  Array.from({ length: count }, (_, i) => {
    const width = card.width / 2;
    const height = card.height / 2;
    const at = { x: card.x + (i % 2) * width + width / 2, y: card.y + Math.floor(i / 2) * height + height / 2 };
    return { at, touch: touchAround(at, Math.max(MIN_TARGET, width), Math.max(MIN_TARGET, height)) };
  });

export const lookLayout = (screen: Size, safeArea: Insets, tab: LookTab, colours: number): LookLayout => {
  const safe = floored(safeArea);
  const header = headerLayout(screen, safe);
  const left = Math.max(SIDE, safe.left);
  const right = screen.width - Math.max(SIDE, safe.right);
  const top = header.back.y + header.back.height + UI.lip + TOP_GAP;
  const height = screen.height - safe.bottom - UI.lip - top;
  const roomy = screen.width >= ROOMY_WIDTH;
  const { share, min, max } = PREVIEW_WIDTH.compact;
  const previewWidth = roomy ? PREVIEW_WIDTH.roomy : Math.min(max, Math.max(min, (right - left) * share));
  const preview = { x: left, y: top, width: previewWidth, height };
  const panel = { x: left + previewWidth + PANEL_GAP, y: top, width: right - left - previewWidth - PANEL_GAP, height };
  const pad = roomy ? PAD : PAD_COMPACT;
  const gap = roomy ? GAP : GAP_COMPACT;
  const tall = height >= TALL_PANEL;
  const tabHeight = (tall ? TAB.roomy : TAB.compact) + 2 * TAB.margin;
  const tabWidth = (panel.width - 2 * pad - 2 * gap) / LOOK_TABS.length;
  const tabs = LOOK_TABS.map((_, i) => ({
    x: panel.x + pad + i * (tabWidth + gap),
    y: panel.y + pad - TAB.margin,
    width: tabWidth,
    height: tabHeight,
  }));
  const gridTop = panel.y + pad + tabHeight - TAB.margin + gap;
  const gridBottom = panel.y + panel.height - pad;
  const aside = tab === 'hair' && roomy;
  const { columns, rows } = aside ? HAIR_ROW : THREE_BY_TWO;
  const swatchRow = aside ? 2 * SWATCH.ring + gap : 0;
  const cardWidth = (panel.width - 2 * pad - (columns - 1) * gap) / columns;
  // a card's lip hangs under its face, so each row takes the lip on top of its height
  const cardHeight = (gridBottom - gridTop - swatchRow - (rows - 1) * gap) / rows - UI.lip;
  const labelSize = roomy ? LABEL_SIZE.roomy : LABEL_SIZE.compact;
  const labelLines = cardWidth >= ONE_LINE_CARD ? 1 : 2;
  const labelHeight = labelLines * labelSize * LINE_HEIGHT;
  const slots = Array.from({ length: columns * rows }, (_, i): CardLayout => {
    const rect = {
      x: panel.x + pad + (i % columns) * (cardWidth + gap),
      y: gridTop + Math.floor(i / columns) * (cardHeight + UI.lip + gap),
      width: cardWidth,
      height: cardHeight,
    };
    const labelTop = rect.y + rect.height - LABEL_BOTTOM - labelHeight;
    const beside = {
      x: rect.x + MARK_COLUMN,
      y: rect.y + CARD_PAD,
      width: rect.width - 2 * MARK_COLUMN,
      height: labelTop - rect.y - CARD_PAD,
    };
    const marks = beside.width < beside.height ? 'row' : 'columns';
    return {
      rect,
      marks,
      picture:
        marks === 'row'
          ? {
              x: rect.x + CARD_PAD,
              y: rect.y + MARK_ROW,
              width: rect.width - 2 * CARD_PAD,
              height: labelTop - rect.y - MARK_ROW,
            }
          : beside,
      label: { x: rect.x, y: labelTop, width: rect.width, height: labelHeight },
      labelSize,
      labelLines,
    };
  });
  const colourCard = tab === 'hair' && !roomy ? slots.pop()?.rect : undefined;
  const cards = slots;
  const swatches = colourCard ? swatchCells(colourCard, colours) : aside ? swatchLine(panel, gridBottom, colours) : [];
  return {
    header,
    preview,
    picture: {
      x: preview.x + PICTURE_INSET,
      y: preview.y + PICTURE_INSET,
      width: preview.width - 2 * PICTURE_INSET,
      height: preview.height - 2 * PICTURE_INSET,
    },
    panel,
    tabs,
    cards,
    ...(colourCard && { colourCard }),
    swatches,
    swatchRadius: colourCard
      ? Math.min(SWATCH.radius, colourCard.width / 4 - 8, colourCard.height / 4 - 8)
      : SWATCH.radius,
    swatchRing: colourCard ? Math.min(SWATCH.ring, colourCard.width / 4 - 3, colourCard.height / 4 - 3) : SWATCH.ring,
  };
};
