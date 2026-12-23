import { PIECES, type PieceKind, type Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import type { ButtonId, FlowState } from './flow';
import type { ResultButtonId } from './game';
import { UI } from '../theme';
import type { Size } from './view';

export const BUTTON_SIZE = 64;
export const TIGHT_BUTTON_SIZE = 56;
export const MIN_TARGET = 48;
export const RIDE_SIZE = 80;
export const RIDE_GAP = 32;
export const CLEAR_GAP = 16;
export const MIN_INSET = 8;
const MAX_GAP = 16;
const PADDING = 8;
const TOP_ROW_HEIGHT = 48;
const SPEED_WIDTH = 232;
const COUNT_WIDTH = 84;
const CARD_WIDTH = 456;
const BUTTON_GAP = 8;
const CARD_HEIGHT = 280;
const CONFIRM_HEIGHT = 176;
const CARD_PADDING = 16;
const BANNER_CARD_BOTTOM = 8;
const BANNER_HEIGHT = 20;
const BANNER_PITCH = 22;
const BANNER_FIRST_Y = 166;
const MAX_BANNERS = 2;
const BUTTON_ICON_X = 24;
const BUTTON_LABEL_SHIFT_X = 20;
const OUTCOME_ICON_WIDTH = 40;
const OUTCOME_GAP = 12;
const GOAL_COUNT = 3;
const GOAL_ICON_X = 12;
const GOAL_TEXT_X = 26;
const STAR_SPACING = 48;
const CHECK_MARK_X = 40;
const CHECK_TEXT_X = 56;
const CHECK_ROW_HEIGHT = 21;
const TOTAL_WIDTH = 160;
const MENU_GAP = 8;
const MENU_CONTENT_GAP = 16;
const PLAY_WIDTH = 240;
const WORLD_CARD_MAX = { width: 220, height: 200 };
const LEVEL_COLUMNS = 5;
const LEVEL_CELL_MAX_HEIGHT = 140;
const SETTINGS_HEIGHT = 200;

export interface Rect extends Point, Size {}

export interface Button extends Rect {
  readonly id: ButtonId;
}

export interface GoalSlot {
  readonly cell: Rect;
  readonly icon: Point;
  readonly text: Point;
}

export interface HudLayout {
  readonly safe: Insets;
  readonly topBar: Rect;
  readonly bottomBar: Rect;
  readonly speed: Rect;
  readonly count: Rect;
  readonly hint: Rect;
  readonly goals: readonly GoalSlot[];
  readonly barPanel: Rect;
  readonly barButtons: readonly Button[];
}

type ConfirmButtonId = Extract<ButtonId, 'cancel' | 'confirm'>;

export interface ConfirmLayout {
  readonly card: Rect;
  readonly prompt: Point;
  readonly buttons: readonly Button[];
  readonly icons: Readonly<Record<ConfirmButtonId, Point>>;
  readonly labels: Readonly<Record<ConfirmButtonId, Point>>;
}

export interface CardLayout {
  readonly card: Rect;
  readonly outcome: Point;
  readonly stars: readonly Point[];
  readonly score: Point;
  readonly checklist: readonly { readonly mark: Point; readonly text: Point }[];
  readonly banners: readonly Rect[];
  readonly buttons: readonly Button[];
}

export const ALL_PIECES = Object.keys(PIECES) as readonly PieceKind[];
export const RESULT_BUTTONS: readonly ResultButtonId[] = ['levels', 'build', 'next'];

export interface ButtonSet {
  readonly confirming?: boolean;
  readonly pieces?: readonly PieceKind[];
  readonly result?: readonly ResultButtonId[];
  readonly banners?: number;
}

const floored = ({ top, right, bottom, left }: Insets): Insets => ({
  top: Math.max(MIN_INSET, top),
  right: Math.max(MIN_INSET, right),
  bottom: Math.max(MIN_INSET, bottom),
  left: Math.max(MIN_INSET, left),
});

// Clear and the tools share one size: the roomy one while a single row of them fits, the tight one when it takes that to fit
export const barButtonSize = (toolCount: number, usableWidth: number): number =>
  [BUTTON_SIZE, TIGHT_BUTTON_SIZE].find(
    (size) => usableWidth - size - CLEAR_GAP - RIDE_SIZE - RIDE_GAP >= toolCount * size + (toolCount - 1) * PADDING,
  ) ?? BUTTON_SIZE;

export const hudLayout = (screen: Size, safeArea: Insets, pieces: readonly PieceKind[] = ALL_PIECES): HudLayout => {
  const safe = floored(safeArea);
  const toolIds: readonly ButtonId[] = [...ALL_PIECES.filter((kind) => pieces.includes(kind)), 'undo'];
  const usable = screen.width - safe.left - safe.right;
  const size = barButtonSize(toolIds.length, usable);
  // Clear sits alone at the left edge and Ride at the right, the tools share what is left between them
  const toolLeft = safe.left + size + CLEAR_GAP;
  const toolArea = usable - size - CLEAR_GAP - RIDE_SIZE - RIDE_GAP;
  const oneRow = toolArea >= toolIds.length * size + (toolIds.length - 1) * PADDING;
  const fitting = Math.floor((toolArea + PADDING) / (size + PADDING));
  const columns = oneRow ? toolIds.length : Math.min(fitting, Math.ceil(toolIds.length / 2));
  const rows = Math.ceil(toolIds.length / columns);
  const gap = Math.min(MAX_GAP, (toolArea - columns * size) / (columns - 1));
  const gridWidth = columns * size + (columns - 1) * gap;
  const gridHeight = rows * size + (rows - 1) * PADDING;
  const barHeight = Math.max(gridHeight, RIDE_SIZE);
  const barTop = screen.height - safe.bottom - UI.lip - barHeight;
  const gridX = toolLeft + (toolArea - gridWidth) / 2;
  const gridY = barTop + (barHeight - gridHeight) / 2;
  const clearButton: Button = {
    id: 'clear',
    x: safe.left,
    y: barTop + (barHeight - size) / 2,
    width: size,
    height: size,
  };
  const ride: Button = {
    id: 'ride',
    x: screen.width - safe.right - RIDE_SIZE,
    y: barTop + (barHeight - RIDE_SIZE) / 2,
    width: RIDE_SIZE,
    height: RIDE_SIZE,
  };
  const speed = {
    x: screen.width - safe.right - SPEED_WIDTH,
    y: safe.top,
    width: SPEED_WIDTH,
    height: TOP_ROW_HEIGHT,
  };
  const count = { ...speed, x: speed.x + SPEED_WIDTH - COUNT_WIDTH, width: COUNT_WIDTH };
  const goalWidth = Math.floor((count.x - safe.left) / GOAL_COUNT);
  return {
    safe,
    topBar: { x: 0, y: 0, width: screen.width, height: safe.top + TOP_ROW_HEIGHT },
    bottomBar: { x: 0, y: barTop - PADDING, width: screen.width, height: screen.height - barTop + PADDING },
    speed,
    // shares the slot of the speed panel: one shows while building, the other while riding
    count,
    goals: Array.from({ length: GOAL_COUNT }, (_, i) => {
      const cell = { x: safe.left + i * goalWidth, y: safe.top, width: goalWidth, height: TOP_ROW_HEIGHT };
      const middle = cell.y + cell.height / 2;
      return {
        cell,
        icon: { x: cell.x + GOAL_ICON_X, y: middle },
        text: { x: cell.x + GOAL_TEXT_X, y: middle },
      };
    }),
    hint: { x: safe.left, y: safe.top, width: speed.x - PADDING - safe.left, height: TOP_ROW_HEIGHT },
    barPanel: {
      x: gridX - PADDING / 2,
      y: gridY - PADDING / 2,
      width: gridWidth + PADDING,
      height: gridHeight + PADDING,
    },
    barButtons: [
      ...toolIds.map((id, i) => ({
        id,
        x: gridX + (i % columns) * (size + gap),
        y: gridY + Math.floor(i / columns) * (size + PADDING),
        width: size,
        height: size,
      })),
      clearButton,
      ride,
    ],
  };
};

const modalRect = (screen: Size, safeArea: Insets, height: number): Rect => {
  const safe = floored(safeArea);
  const width = Math.min(CARD_WIDTH, screen.width - safe.left - safe.right);
  return {
    x: safe.left + (screen.width - safe.left - safe.right - width) / 2,
    y: safe.top + (screen.height - safe.top - safe.bottom - height) / 2,
    width,
    height,
  };
};

const modalButton = (card: Rect, id: ButtonId, column: number, columns = 2, bottom = CARD_PADDING): Button => {
  const width = (card.width - 2 * CARD_PADDING - (columns - 1) * BUTTON_GAP) / columns;
  return {
    id,
    x: card.x + CARD_PADDING + column * (width + BUTTON_GAP),
    y: card.y + card.height - bottom - BUTTON_SIZE,
    width,
    height: BUTTON_SIZE,
  };
};

const buttonIcon = ({ x, y, height }: Button): Point => ({ x: x + BUTTON_ICON_X, y: y + height / 2 });

const buttonLabel = ({ x, y, width, height }: Button): Point => ({
  x: x + width / 2 + BUTTON_LABEL_SHIFT_X,
  y: y + height / 2,
});

// banners need the room of the card's own rows, so with any banner the score shares the stars' row,
// the checklist moves up and the buttons sit closer to the card's bottom edge
export const cardLayout = (
  screen: Size,
  safeArea: Insets,
  result: readonly ResultButtonId[] = RESULT_BUTTONS,
  bannerCount = 0,
): CardLayout => {
  const card = modalRect(screen, safeArea, CARD_HEIGHT);
  const centre = card.x + card.width / 2;
  const at = (dy: number): Point => ({ x: centre, y: card.y + dy });
  const banners = bannerCount > 0;
  const rows = (first: number, pitch: number): CardLayout['checklist'] =>
    [0, 1, 2].map((i) => {
      const y = card.y + first + i * pitch;
      return { mark: { x: card.x + CHECK_MARK_X, y }, text: { x: card.x + CHECK_TEXT_X, y } };
    });
  const starsRow = at(banners ? 68 : 70);
  const shift = banners ? -card.width / 4 : 0;
  return {
    card,
    outcome: at(banners ? 24 : 28),
    stars: [-1, 0, 1].map((i) => ({ x: centre + shift + i * STAR_SPACING, y: starsRow.y })),
    score: banners ? { x: centre + card.width / 4, y: starsRow.y } : at(108),
    checklist: banners ? rows(100, CHECK_ROW_HEIGHT) : rows(144, CHECK_ROW_HEIGHT),
    banners: Array.from({ length: Math.min(bannerCount, MAX_BANNERS) }, (_, i) => ({
      x: card.x + CARD_PADDING,
      y: card.y + BANNER_FIRST_Y + i * BANNER_PITCH - BANNER_HEIGHT / 2,
      width: card.width - 2 * CARD_PADDING,
      height: BANNER_HEIGHT,
    })),
    buttons: result.map((id, column) =>
      modalButton(card, id, column, result.length, banners ? BANNER_CARD_BOTTOM : CARD_PADDING),
    ),
  };
};

export const confirmLayout = (screen: Size, safeArea: Insets): ConfirmLayout => {
  const card = modalRect(screen, safeArea, CONFIRM_HEIGHT);
  const cancel = modalButton(card, 'cancel', 0);
  const confirm = modalButton(card, 'confirm', 1);
  return {
    card,
    prompt: { x: card.x + card.width / 2, y: card.y + 44 },
    buttons: [cancel, confirm],
    icons: { cancel: buttonIcon(cancel), confirm: buttonIcon(confirm) },
    labels: { cancel: buttonLabel(cancel), confirm: buttonLabel(confirm) },
  };
};

// the label width is only known once the text is set, so the scene passes it in
export const outcomeRow = ({ x, y }: Point, labelWidth: number): { readonly icon: Point; readonly label: Point } => {
  const left = x - (OUTCOME_ICON_WIDTH + OUTCOME_GAP + labelWidth) / 2;
  return {
    icon: { x: left + OUTCOME_ICON_WIDTH / 2, y },
    label: { x: left + OUTCOME_ICON_WIDTH + OUTCOME_GAP + labelWidth / 2, y },
  };
};

export const buttonLayout = (
  screen: FlowState['screen'],
  size: Size,
  safeArea: Insets,
  { confirming = false, pieces = ALL_PIECES, result = RESULT_BUTTONS, banners = 0 }: ButtonSet = {},
): readonly Button[] => {
  if (screen === 'playing') return [];
  if (screen === 'score') return cardLayout(size, safeArea, result, banners).buttons;
  return confirming ? confirmLayout(size, safeArea).buttons : hudLayout(size, safeArea, pieces).barButtons;
};

// only the build screen has buttons to put on a bottom bar
export const hudStrips = (screen: FlowState['screen'], { topBar, bottomBar }: HudLayout): readonly Rect[] =>
  screen === 'build' ? [topBar, bottomBar] : [topBar];

// the strips are opaque, so the world is fitted between them; the margin is breathing room inside that area
export const worldInsets = (
  screen: FlowState['screen'],
  { safe, topBar, bottomBar }: HudLayout,
  margin: number,
): Insets => ({
  top: topBar.height + margin,
  right: safe.right + margin,
  bottom: (screen === 'build' ? bottomBar.height : safe.bottom) + margin,
  left: safe.left + margin,
});

export const hitButton = (buttons: readonly Button[], { x, y }: Point): ButtonId | undefined =>
  buttons.find((b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height)?.id;

export interface HeaderLayout {
  readonly back: Rect;
  readonly title: Rect;
  readonly total: Rect;
}

export interface HomeLayout {
  readonly title: Rect;
  readonly play: Rect;
  readonly settings: Rect;
}

export interface MenuGridLayout {
  readonly header: HeaderLayout;
  readonly slots: readonly Rect[];
}

export interface SettingsLayout {
  readonly card: Rect;
  readonly title: Rect;
  readonly body: Rect;
  readonly ok: Rect;
}

const headerLayout = (screen: Size, safe: Insets): HeaderLayout => {
  const back = { x: safe.left, y: safe.top, width: TOP_ROW_HEIGHT, height: TOP_ROW_HEIGHT };
  const total = { x: screen.width - safe.right - TOTAL_WIDTH, y: safe.top, width: TOTAL_WIDTH, height: TOP_ROW_HEIGHT };
  const left = back.x + back.width + MENU_GAP;
  return { back, total, title: { ...back, x: left, width: total.x - MENU_GAP - left } };
};

export const homeLayout = (screen: Size, safeArea: Insets): HomeLayout => {
  const safe = floored(safeArea);
  const usable = screen.width - safe.left - safe.right;
  const middle = safe.left + usable / 2;
  const play = {
    x: middle - PLAY_WIDTH / 2,
    y: safe.top + (screen.height - safe.top - safe.bottom) * 0.6,
    width: PLAY_WIDTH,
    height: BUTTON_SIZE,
  };
  const title = {
    x: safe.left,
    y: safe.top + TOP_ROW_HEIGHT,
    width: usable,
    height: play.y - safe.top - TOP_ROW_HEIGHT,
  };
  const settings = {
    x: screen.width - safe.right - TOP_ROW_HEIGHT,
    y: safe.top,
    width: TOP_ROW_HEIGHT,
    height: TOP_ROW_HEIGHT,
  };
  return { title, play, settings };
};

export const settingsLayout = (screen: Size, safeArea: Insets): SettingsLayout => {
  const card = modalRect(screen, safeArea, SETTINGS_HEIGHT);
  const row = { x: card.x, width: card.width, height: TOP_ROW_HEIGHT };
  return {
    card,
    title: { ...row, y: card.y + CARD_PADDING },
    body: { ...row, y: card.y + CARD_PADDING + TOP_ROW_HEIGHT },
    ok: {
      x: card.x + CARD_PADDING,
      y: card.y + card.height - CARD_PADDING - BUTTON_SIZE,
      width: card.width - 2 * CARD_PADDING,
      height: BUTTON_SIZE,
    },
  };
};

const gridLayout = (
  screen: Size,
  safeArea: Insets,
  count: number,
  columns: number,
  max: { readonly width: number; readonly height: number },
): MenuGridLayout => {
  const safe = floored(safeArea);
  const header = headerLayout(screen, safe);
  const rows = Math.ceil(count / columns);
  const top = safe.top + TOP_ROW_HEIGHT + MENU_CONTENT_GAP;
  const usable = screen.width - safe.left - safe.right;
  const width = Math.min(max.width, (usable - (columns - 1) * MENU_GAP) / columns);
  const height = Math.min(max.height, (screen.height - safe.bottom - top - (rows - 1) * MENU_GAP) / rows);
  const shown = Math.min(count, columns);
  const left = safe.left + (usable - (shown * width + (shown - 1) * MENU_GAP)) / 2;
  const slots = Array.from({ length: count }, (_, i) => ({
    x: left + (i % columns) * (width + MENU_GAP),
    y: top + Math.floor(i / columns) * (height + MENU_GAP),
    width,
    height,
  }));
  return { header, slots };
};

// every world card sits in one row; more worlds than fit would need scrolling
export const worldMapLayout = (screen: Size, safeArea: Insets, count: number): MenuGridLayout =>
  gridLayout(screen, safeArea, count, Math.max(1, count), WORLD_CARD_MAX);

export const levelSelectLayout = (screen: Size, safeArea: Insets, count: number): MenuGridLayout =>
  gridLayout(screen, safeArea, count, LEVEL_COLUMNS, {
    width: Number.POSITIVE_INFINITY,
    height: LEVEL_CELL_MAX_HEIGHT,
  });
