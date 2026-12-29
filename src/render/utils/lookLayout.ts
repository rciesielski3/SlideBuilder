import { LOOK_SLOTS, PACK_KEYS, type LookSlot, type Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import { FRAME, ICON_GAP, KEY_REACH, LOCK_REACH, MARK_GAP, starExtent, starReach, WORN_BADGE } from '../ui/items';
import { keyPillWidth } from '../ui/screen';
import {
  floored,
  headerLayout,
  MENU_GAP,
  MIN_TARGET,
  PAGER,
  pagerLayout,
  type HeaderLayout,
  type PagerLayout,
  type Rect,
} from './layout';
import type { Size } from './view';

export const LOOK_TABS = LOOK_SLOTS;
export type LookTab = LookSlot;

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
const FLAT_CLEAR = FRAME.flat.line / 2 + MARK_GAP;
const WORN_CLEAR = FRAME.worn.line / 2 + MARK_GAP;
const BADGE_REACH = WORN_BADGE.radius + WORN_BADGE.line / 2;
export const LOCK_SCALE = 0.7;
/** From the card's top left corner to the padlock. */
export const LOCK_AT = {
  x: FLAT_CLEAR + LOCK_REACH.side * LOCK_SCALE,
  y: FLAT_CLEAR + LOCK_REACH.above * LOCK_SCALE,
} as const;
/** From the card's top right corner to the worn badge: `x` leftwards, `y` down. */
export const BADGE_AT = { x: WORN_CLEAR + BADGE_REACH, y: WORN_CLEAR + BADGE_REACH } as const;
// the stars of a trophy stand in a line, down the right edge or along the top; a card too short for the
// column takes them one over two, smaller
const GOLD_STAR = { radius: 6, pitch: 13 } as const;
const CLUSTER = { radius: 5.5, pitch: 10 } as const;
const GOLD = starExtent(GOLD_STAR.radius);
const SMALL = starExtent(CLUSTER.radius);
// the side tip of the top star reaches as far out as a mark may, so it has to sit below the corner's curve
const LINE_TOP = UI.radius + GOLD.tipRise;
const CLUSTER_TOP = FLAT_CLEAR + SMALL.above;
const COLUMN_BOTTOM = LINE_TOP + 2 * GOLD_STAR.pitch + GOLD.below;
// the lock, the stars and the badge stand in these columns, so the drawing never lies under them
const MARK_COLUMN = Math.ceil(
  Math.max(
    LOCK_AT.x + LOCK_REACH.side * LOCK_SCALE,
    BADGE_AT.x + BADGE_REACH,
    FLAT_CLEAR + 2 * SMALL.side + CLUSTER.pitch,
  ),
);
// a tall, narrow card gives the marks a row of their own, so the drawing takes the whole width below it
const MARK_ROW = Math.ceil(
  Math.max(LOCK_AT.y + LOCK_REACH.below * LOCK_SCALE, BADGE_AT.y + BADGE_REACH, LINE_TOP + GOLD.below),
);
const SWATCH = { radius: 21, ring: 30, touch: 60, pitch: 76 } as const;
export const LABEL_SIZE = { roomy: 13, compact: 11 } as const;
// a card this wide holds the longest name on one line, so the picture gets the room of the second
const ONE_LINE_CARD = 150;
const LINE_HEIGHT = 1.35;

const THREE_BY_TWO = { columns: 3, rows: 2 } as const;
// the five hairstyles fit one row only where the cards stay wide enough for their names
const HAIR_ROW = { columns: 5, rows: 1 } as const;
/** What a page of a tab holds: three by two, or the five hairstyles with the colours beside or under them. */
export const LOOK_CARDS: Readonly<Record<LookTab, number>> = { head: 6, top: 6, hair: 5 };

// the pager in the top bar keeps room for five dots at their full pitch, so it stands still whatever the page count;
// only 4 dp stand beside the outer dots because the title of the narrowest screens needs the rest
const PAGER_DOTS = { room: 5, side: 4 } as const;
const PAGER_BLOCK = 2 * PAGER.arrow + PAGER_DOTS.room * PAGER.pitch + 2 * PAGER_DOTS.side;
const PAGER_ARROW_AT = (PAGER_BLOCK - PAGER.arrow) / 2;
// the key counter is counted as there with the most keys that can be held, so the pager does not move when keys come and go
const COUNTER_ROOM = keyPillWidth(String(Object.values(PACK_KEYS).reduce((sum, keys) => sum + keys, 0)));
// the card outlines and lips reach this far outside the card rows
const AREA_BLEED = 4;

export interface CardLayout {
  readonly rect: Rect;
  readonly picture: Rect;
  /** The room for a name, which can take two lines. */
  readonly label: Rect;
  readonly labelSize: number;
  readonly labelLines: 1 | 2;
  readonly marks: 'columns' | 'row';
  /** Where the three stars of a trophy stand. */
  readonly trophy: { readonly radius: number; readonly at: readonly Point[] };
}

export interface LookLayout {
  readonly header: HeaderLayout;
  readonly preview: Rect;
  readonly picture: Rect;
  readonly panel: Rect;
  readonly tabs: readonly Rect[];
  /** The arrows and the dots in the top bar; only when the things do not fit one page. */
  readonly pager?: PagerLayout;
  /** The rows of cards, outlines included: where a swipe turns the page and where the pages are clipped. */
  readonly area: Rect;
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

// two columns inside one card, the colours centred in it; a touch area keeps the smallest size, so where the card is too
// short for the rows it reaches out over the gap above and the lip below, never over a neighbour
const swatchCells = (card: Rect, count: number, room: { above: number }): LookLayout['swatches'] => {
  const rows = Math.ceil(count / 2);
  const touch = { width: Math.max(MIN_TARGET, card.width / 2), height: Math.max(MIN_TARGET, card.height / 2) };
  const top = Math.max(card.y - room.above, card.y + (card.height - rows * touch.height) / 2);
  const left = card.x + (card.width - 2 * touch.width) / 2;
  return Array.from({ length: count }, (_, i) => {
    const column = i % 2;
    const row = Math.floor(i / 2);
    const at = {
      x: card.x + card.width * (0.25 + 0.5 * column),
      y: card.y + (card.height * (1 + 2 * row)) / (2 * rows),
    };
    return {
      at,
      touch: { x: left + column * touch.width, y: top + row * touch.height, width: touch.width, height: touch.height },
    };
  });
};

const trophyStars = (rect: Rect, marks: CardLayout['marks'], room: number): CardLayout['trophy'] => {
  const right = rect.x + rect.width - FLAT_CLEAR;
  const { radius, pitch } = GOLD_STAR;
  if (marks === 'row') {
    const at = [2, 1, 0].map((i) => ({ x: right - GOLD.side - i * pitch, y: rect.y + LINE_TOP }));
    return { radius, at };
  }
  if (COLUMN_BOTTOM <= room) {
    const at = [0, 1, 2].map((i) => ({ x: right - GOLD.side, y: rect.y + LINE_TOP + i * pitch }));
    return { radius, at };
  }
  const x = right - SMALL.side;
  const low = rect.y + CLUSTER_TOP + CLUSTER.pitch;
  return {
    radius: CLUSTER.radius,
    at: [
      { x: x - CLUSTER.pitch / 2, y: rect.y + CLUSTER_TOP },
      { x: x - CLUSTER.pitch, y: low },
      { x, y: low },
    ],
  };
};

export interface LookSpec {
  readonly tab: LookTab;
  readonly colours: number;
  /** How many tabs the screen has; they share the width of the panel. */
  readonly tabs?: number;
  /** How many pages the things of the tab fill. */
  readonly pages?: number;
}

export const lookLayout = (
  screen: Size,
  safeArea: Insets,
  { tab, colours, tabs: tabCount = LOOK_TABS.length, pages = 1 }: LookSpec,
): LookLayout => {
  const safe = floored(safeArea);
  const left = Math.max(SIDE, safe.left);
  const right = screen.width - Math.max(SIDE, safe.right);
  const base = headerLayout(screen, safe);
  // the counter ends where the panel does, not at the screen's safe edge
  const shift = base.total.x + base.total.width - right;
  const shifted = {
    ...base,
    total: { ...base.total, x: base.total.x - shift },
    title: { ...base.title, width: base.title.width - shift },
  };
  const top = shifted.back.y + shifted.back.height + UI.lip + TOP_GAP;
  const height = screen.height - safe.bottom - UI.lip - top;
  const roomy = screen.width >= ROOMY_WIDTH;
  const { share, min, max } = PREVIEW_WIDTH.compact;
  const previewWidth = roomy ? PREVIEW_WIDTH.roomy : Math.min(max, Math.max(min, (right - left) * share));
  const preview = { x: left, y: top, width: previewWidth, height };
  const panel = { x: left + previewWidth + PANEL_GAP, y: top, width: right - left - previewWidth - PANEL_GAP, height };
  const pad = roomy ? PAD : PAD_COMPACT;
  const gap = roomy ? GAP : GAP_COMPACT;
  // centred over the panel when that keeps clear of the counter, else as far left as the counter needs
  const blockLeft = Math.min(
    panel.x + panel.width / 2 - PAGER_BLOCK / 2,
    shifted.total.x + shifted.total.width - COUNTER_ROOM - MENU_GAP - PAGER_BLOCK,
  );
  const pager = pages > 1 ? pagerLayout(blockLeft + PAGER_BLOCK / 2, shifted.back.y, pages, PAGER_ARROW_AT) : undefined;
  const header = pager
    ? { ...shifted, title: { ...shifted.title, width: pager.prev.x - MENU_GAP - shifted.title.x } }
    : shifted;
  const tall = height >= TALL_PANEL;
  const tabHeight = (tall ? TAB.roomy : TAB.compact) + 2 * TAB.margin;
  const tabWidth = (panel.width - 2 * pad - (tabCount - 1) * gap) / tabCount;
  const tabs = Array.from({ length: tabCount }, (_, i) => ({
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
    const marks = rect.width < rect.height ? 'row' : 'columns';
    return {
      rect,
      marks,
      trophy: trophyStars(rect, marks, labelTop - rect.y),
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
  const swatches = colourCard
    ? swatchCells(colourCard, colours, { above: gap + UI.lip })
    : aside
      ? swatchLine(panel, gridBottom, colours)
      : [];
  const first = slots[0]?.rect ?? panel;
  const area = {
    x: first.x - AREA_BLEED,
    y: gridTop - AREA_BLEED,
    width: panel.width - 2 * pad + 2 * AREA_BLEED,
    height: rows * (cardHeight + UI.lip) + (rows - 1) * gap + 2 * AREA_BLEED,
  };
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
    ...(pager && { pager }),
    area,
    cards,
    ...(colourCard && { colourCard }),
    swatches,
    swatchRadius: colourCard
      ? Math.min(SWATCH.radius, colourCard.width / 4 - 8, colourCard.height / 4 - 8)
      : SWATCH.radius,
    swatchRing: colourCard ? Math.min(SWATCH.ring, colourCard.width / 4 - 3, colourCard.height / 4 - 3) : SWATCH.ring,
  };
};

// B4-unlock: the thing in a disc on the left, what it takes on the right, one or two buttons under them;
// a short screen scales the card down
const UNLOCK = {
  width: 440,
  height: 286,
  title: 31,
  disc: { x: 93, y: 119, radius: 57, pictureShare: 1.16 },
  lines: { text: 206, level: 95, key: 142, alone: 119 },
  button: 60,
  // the key label with its icon is the longest thing on a button, so Use takes the larger share
  useShare: 0.6,
  padding: 16,
  bottom: 27,
} as const;

// the star and the key both stand `ICON_GAP` clear of the text column, whatever the scale
export const UNLOCK_STAR_RADIUS = 14;

export interface UnlockLayout {
  readonly card: Rect;
  readonly title: Point;
  readonly disc: Rect;
  readonly picture: Rect;
  /** Where each line stands: its text starts at `at`, its icon at `icon`, and the text is wrapped to `width`. */
  readonly level: { readonly at: Point; readonly icon: Point; readonly width: number };
  readonly key: { readonly at: Point; readonly icon: Point; readonly width: number };
  /** The button that closes the window, then, with a key, the one that spends it. */
  readonly buttons: readonly Rect[];
}

export const unlockLayout = (screen: Size, safeArea: Insets, withKey: boolean): UnlockLayout => {
  const safe = floored(safeArea);
  const usable = { width: screen.width - safe.left - safe.right, height: screen.height - safe.top - safe.bottom };
  const k = Math.min(1, usable.height / UNLOCK.height);
  const width = Math.min(UNLOCK.width, usable.width);
  const height = UNLOCK.height * k;
  const card = { x: safe.left + (usable.width - width) / 2, y: safe.top + (usable.height - height) / 2, width, height };
  const radius = UNLOCK.disc.radius * k;
  const centre = { x: card.x + UNLOCK.disc.x * k, y: card.y + UNLOCK.disc.y * k };
  const side = 2 * radius * UNLOCK.disc.pictureShare;
  const textX = card.x + UNLOCK.lines.text * k;
  const line = (y: number, reach: number): UnlockLayout['level'] => ({
    at: { x: textX, y: card.y + y * k },
    icon: { x: textX - ICON_GAP - reach, y: card.y + y * k },
    width: card.x + width - UNLOCK.padding - textX,
  });
  const buttonHeight = UNLOCK.button * k;
  const y = card.y + height - UNLOCK.bottom * k - buttonHeight;
  const room = width - 3 * UNLOCK.padding;
  const use = room * UNLOCK.useShare;
  return {
    card,
    title: { x: card.x + width / 2, y: card.y + UNLOCK.title * k },
    disc: { x: centre.x - radius, y: centre.y - radius, width: 2 * radius, height: 2 * radius },
    picture: { x: centre.x - side / 2, y: centre.y - side / 2, width: side, height: side },
    level: line(withKey ? UNLOCK.lines.level : UNLOCK.lines.alone, starReach(UNLOCK_STAR_RADIUS)),
    key: line(UNLOCK.lines.key, KEY_REACH.right),
    buttons: withKey
      ? [
          { x: card.x + UNLOCK.padding, y, width: room - use, height: buttonHeight },
          { x: card.x + 2 * UNLOCK.padding + room - use, y, width: use, height: buttonHeight },
        ]
      : [{ x: card.x + UNLOCK.padding, y, width: width - 2 * UNLOCK.padding, height: buttonHeight }],
  };
};
