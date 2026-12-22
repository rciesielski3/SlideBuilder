import { PIECES, type PieceKind, type Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import type { ButtonId, FlowState } from './flow';
import type { Size } from './view';

export const BUTTON_SIZE = 64;
export const RIDE_SIZE = 80;
export const RIDE_GAP = 32;
export const CLEAR_GAP = 16;
export const MIN_INSET = 8;
const MAX_GAP = 16;
const PADDING = 8;
const TOP_ROW_HEIGHT = 48;
const SPEED_WIDTH = 216;
const COUNT_WIDTH = 88;
const CARD_WIDTH = 400;
const CARD_HEIGHT = 272;
const CONFIRM_HEIGHT = 176;
const CARD_PADDING = 16;
const BUTTON_ICON_X = 24;
const BUTTON_LABEL_SHIFT_X = 20;
const OUTCOME_ICON_WIDTH = 40;
const OUTCOME_GAP = 12;

export interface Rect extends Point, Size {}

export interface Button extends Rect {
  readonly id: ButtonId;
}

export interface HudLayout {
  readonly safe: Insets;
  readonly topBar: Rect;
  readonly bottomBar: Rect;
  readonly speed: Rect;
  readonly count: Rect;
  readonly hint: Rect;
  readonly barPanel: Rect;
  readonly barButtons: readonly Button[];
}

type CardButtonId = Extract<ButtonId, 'build' | 'replay'>;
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
  readonly caption: Point;
  readonly score: Point;
  readonly topSpeed: Point;
  readonly buttons: readonly Button[];
  readonly icons: Readonly<Record<CardButtonId, Point>>;
  readonly labels: Readonly<Record<CardButtonId, Point>>;
}

const TOOL_IDS: readonly ButtonId[] = [...(Object.keys(PIECES) as PieceKind[]), 'undo'];

const floored = ({ top, right, bottom, left }: Insets): Insets => ({
  top: Math.max(MIN_INSET, top),
  right: Math.max(MIN_INSET, right),
  bottom: Math.max(MIN_INSET, bottom),
  left: Math.max(MIN_INSET, left),
});

export const hudLayout = (screen: Size, safeArea: Insets): HudLayout => {
  const safe = floored(safeArea);
  const usable = screen.width - safe.left - safe.right;
  // Clear sits alone at the left edge and Ride at the right, the tools share what is left between them
  const toolLeft = safe.left + BUTTON_SIZE + CLEAR_GAP;
  const toolArea = usable - BUTTON_SIZE - CLEAR_GAP - RIDE_SIZE - RIDE_GAP;
  const oneRow = toolArea >= TOOL_IDS.length * BUTTON_SIZE + (TOOL_IDS.length - 1) * PADDING;
  const fitting = Math.floor((toolArea + PADDING) / (BUTTON_SIZE + PADDING));
  const columns = oneRow ? TOOL_IDS.length : Math.min(fitting, Math.ceil(TOOL_IDS.length / 2));
  const rows = Math.ceil(TOOL_IDS.length / columns);
  const gap = Math.min(MAX_GAP, (toolArea - columns * BUTTON_SIZE) / (columns - 1));
  const gridWidth = columns * BUTTON_SIZE + (columns - 1) * gap;
  const gridHeight = rows * BUTTON_SIZE + (rows - 1) * PADDING;
  const barHeight = Math.max(gridHeight, RIDE_SIZE);
  const barTop = screen.height - safe.bottom - barHeight;
  const gridX = toolLeft + (toolArea - gridWidth) / 2;
  const gridY = barTop + (barHeight - gridHeight) / 2;
  const clearButton: Button = {
    id: 'clear',
    x: safe.left,
    y: barTop + (barHeight - BUTTON_SIZE) / 2,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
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
  return {
    safe,
    topBar: { x: 0, y: 0, width: screen.width, height: safe.top + TOP_ROW_HEIGHT },
    bottomBar: { x: 0, y: barTop - PADDING, width: screen.width, height: screen.height - barTop + PADDING },
    speed,
    // shares the slot of the speed panel: one shows while building, the other while riding
    count: { ...speed, x: speed.x + SPEED_WIDTH - COUNT_WIDTH, width: COUNT_WIDTH },
    hint: { x: safe.left, y: safe.top, width: speed.x - PADDING - safe.left, height: TOP_ROW_HEIGHT },
    barPanel: {
      x: gridX - PADDING / 2,
      y: gridY - PADDING / 2,
      width: gridWidth + PADDING,
      height: gridHeight + PADDING,
    },
    barButtons: [
      ...TOOL_IDS.map((id, i) => ({
        id,
        x: gridX + (i % columns) * (BUTTON_SIZE + gap),
        y: gridY + Math.floor(i / columns) * (BUTTON_SIZE + PADDING),
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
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

const modalButton = (card: Rect, id: ButtonId, column: number): Button => {
  const width = (card.width - 3 * CARD_PADDING) / 2;
  return {
    id,
    x: card.x + CARD_PADDING + column * (width + CARD_PADDING),
    y: card.y + card.height - CARD_PADDING - BUTTON_SIZE,
    width,
    height: BUTTON_SIZE,
  };
};

const buttonIcon = ({ x, y, height }: Button): Point => ({ x: x + BUTTON_ICON_X, y: y + height / 2 });

const buttonLabel = ({ x, y, width, height }: Button): Point => ({
  x: x + width / 2 + BUTTON_LABEL_SHIFT_X,
  y: y + height / 2,
});

export const cardLayout = (screen: Size, safeArea: Insets): CardLayout => {
  const card = modalRect(screen, safeArea, CARD_HEIGHT);
  const at = (dy: number): Point => ({ x: card.x + card.width / 2, y: card.y + dy });
  const build = modalButton(card, 'build', 0);
  const replay = modalButton(card, 'replay', 1);
  return {
    card,
    outcome: at(36),
    caption: at(76),
    score: at(120),
    topSpeed: at(166),
    buttons: [build, replay],
    icons: { build: buttonIcon(build), replay: buttonIcon(replay) },
    labels: { build: buttonLabel(build), replay: buttonLabel(replay) },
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
  confirming = false,
): readonly Button[] => {
  if (screen === 'playing') return [];
  if (screen === 'score') return cardLayout(size, safeArea).buttons;
  return confirming ? confirmLayout(size, safeArea).buttons : hudLayout(size, safeArea).barButtons;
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
