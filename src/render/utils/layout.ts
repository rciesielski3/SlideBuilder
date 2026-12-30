import { PIECES, type PieceKind, type Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import type { ButtonId, FlowState } from './flow';
import type { ResultButtonId, ResultWindow } from './game';
import { UI } from '../theme';
import { GAUGE } from './gauge';
import { CARDS_PER_PAGE, mapPageCount } from './mapPages';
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
export const MENU_GAP = 8;
const SKIP_CHIP = { width: 64, height: 44 } as const;

export interface Rect extends Point, Size {}

export interface Button extends Rect {
  readonly id: ButtonId;
}

export interface GoalPill {
  readonly rect: Rect;
  readonly star: Point;
  /** None on the score goal: its star is its icon. */
  readonly icon?: Point;
  readonly text: Point;
}

export interface HudLayout {
  readonly safe: Insets;
  readonly topBar: Rect;
  readonly bottomBar: Rect;
  /** The speedometer dial, bottom left. */
  readonly gauge: Rect;
  readonly back: Button;
  /** Where the goal pills line up, between the back button and the piece counter. */
  readonly goals: Rect;
  /** The ride has no back button or counter, so its pills start at the corner. */
  readonly rideGoals: Rect;
  /** The skip chip, bottom right; it only shows, a tap anywhere skips. */
  readonly skip: Rect;
  readonly count: Rect;
  readonly countIcon: Point;
  readonly countText: Point;
  readonly hint: Rect;
  readonly barButtons: readonly Button[];
}

type ConfirmButtonId = Extract<ButtonId, 'cancel' | 'confirm'>;

export interface ConfirmLayout {
  readonly card: Rect;
  readonly title: Point;
  readonly body: Point;
  readonly buttons: readonly (Button & { readonly id: ConfirmButtonId })[];
}

type RewardButtonId = Extract<ButtonId, 'later' | 'wear' | 'go'>;

export interface RewardLayout {
  readonly card: Rect;
  readonly title: Point;
  /** The yellow disc a reward's picture stands on. */
  readonly disc: Point & { readonly radius: number };
  readonly picture: Rect;
  /** Where the slide of a new world stands instead. */
  readonly preview: Rect;
  readonly name: Point;
  readonly buttons: readonly (Button & { readonly id: RewardButtonId })[];
}

export interface ResultRowLayout {
  readonly rect: Rect;
  readonly star: Point;
  readonly icon: Point;
  readonly text: Point;
  readonly wrap: number;
  /** Only the score goal gets a bar; it has no icon, so its label starts where the icon would be, above the bar. */
  readonly barText: Point;
  /** No mark sits beside a bar, so its label may run past the end of the bar. */
  readonly barWrap: number;
  readonly mark: Point;
  readonly bar: Rect;
}

export interface CardLayout {
  readonly card: Rect;
  readonly title: Point;
  readonly stars: readonly (Point & { readonly radius: number })[];
  readonly score: Point;
  readonly scoreSize: number;
  readonly rows: readonly ResultRowLayout[];
  readonly buttons: readonly Button[];
  /** The main action, drawn green: the last button. */
  readonly main: ButtonId | undefined;
}

export const ALL_PIECES = Object.keys(PIECES) as readonly PieceKind[];
export const RESULT_BUTTONS: readonly ResultButtonId[] = ['levels', 'build', 'next'];

export interface ButtonSet {
  readonly confirming?: boolean;
  /** The kind of the window up over the result; it takes every tap. */
  readonly window?: ResultWindow['kind'];
  readonly pieces?: readonly PieceKind[];
  readonly result?: readonly ResultButtonId[];
}

export const floored = ({ top, right, bottom, left }: Insets): Insets => ({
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
  const gauge = {
    x: safe.left,
    y: screen.height - safe.bottom - GAUGE.radius * 2,
    width: GAUGE.radius * 2,
    height: GAUGE.radius * 2,
  };
  const header = headerLayout(screen, safe);
  const count = { ...header.total, x: screen.width - safe.right - COUNT_PILL.width, width: COUNT_PILL.width };
  const middle = count.y + count.height / 2;
  return {
    safe,
    topBar: { x: 0, y: 0, width: screen.width, height: safe.top + TOP_ROW_HEIGHT },
    bottomBar: { x: 0, y: barTop - PADDING, width: screen.width, height: screen.height - barTop + PADDING },
    gauge,
    back: { id: 'back', ...header.back },
    goals: { ...header.title, width: count.x - MENU_GAP - header.title.x },
    rideGoals: { ...header.title, x: safe.left, width: screen.width - safe.left - safe.right },
    skip: {
      x: screen.width - safe.right - SKIP_CHIP.width,
      y: screen.height - safe.bottom - SKIP_CHIP.height,
      ...SKIP_CHIP,
    },
    count,
    countIcon: { x: count.x + COUNT_PILL.icon, y: middle },
    countText: { x: count.x + COUNT_PILL.text, y: middle },
    hint: { x: safe.left, y: safe.top, width: count.x - PADDING - safe.left, height: TOP_ROW_HEIGHT },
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

// B4-build: a pill per goal sized to its number, the star first and the goal icon after it
const GOAL_PILL = { star: 16, icon: 44, text: 60, scoreText: 34, padding: 10, iconOnly: 64, gap: 6 } as const;
// the mockup's estimate for a 16 dp digit; the layout spec measures the real text against it
export const PILL_CHAR = 9;
// B4-build puts the piece at 22; the number is centred in the room right of it, so 12/12 fits too
const COUNT_PILL = { width: 96, icon: 22, text: 66 } as const;

export const goalPills = (
  area: Rect,
  goals: readonly { readonly goal: { readonly type: string }; readonly chip: string }[],
): readonly GoalPill[] => {
  let x = area.x;
  const y = area.y + area.height / 2;
  return goals.map(({ goal, chip }) => {
    const scored = goal.type === 'minScore';
    const textX = scored ? GOAL_PILL.scoreText : GOAL_PILL.text;
    const width = chip === '' ? GOAL_PILL.iconOnly : textX + chip.length * PILL_CHAR + GOAL_PILL.padding;
    const pill: GoalPill = {
      rect: { x, y: area.y, width, height: area.height },
      star: { x: x + GOAL_PILL.star, y },
      ...(!scored && { icon: { x: x + GOAL_PILL.icon, y } }),
      text: { x: x + textX, y },
    };
    x += width + GOAL_PILL.gap;
    return pill;
  });
};

// B4-result: title, stars and score on the left, a row per goal on the right, the actions below
const RESULT = {
  width: 600,
  height: 316,
  padding: 16,
  left: 0.42,
  button: { height: 60, compactHeight: 52, bottom: 24, compactBottom: 20, compactBelow: 300 },
  gap: 12,
  rows: {
    top: 18,
    height: 54,
    gap: 8,
    star: 20,
    icon: 46,
    text: 66,
    markRoom: 40,
    mark: 24,
    barLeft: 48,
    barRight: 18,
    barTextRight: 8,
  },
  bar: { height: 9, at: 0.66, text: 0.33 },
  // mockup positions in a content area this tall and a column this wide; smaller cards scale them down
  content: { height: 220, width: 252, title: 30, stars: [90, 82, 90], dx: 68, radii: [27, 35, 27], score: 158 },
  scoreSize: 50,
} as const;

export const cardLayout = (
  screen: Size,
  safeArea: Insets,
  result: readonly ResultButtonId[] = RESULT_BUTTONS,
): CardLayout => {
  const safe = floored(safeArea);
  const width = Math.min(RESULT.width, screen.width - safe.left - safe.right);
  const height = Math.min(RESULT.height, screen.height - safe.top - safe.bottom);
  const card = {
    x: safe.left + (screen.width - safe.left - safe.right - width) / 2,
    y: safe.top + (screen.height - safe.top - safe.bottom - height) / 2,
    width,
    height,
  };
  const { padding } = RESULT;
  const compact = height < RESULT.button.compactBelow;
  const buttonHeight = compact ? RESULT.button.compactHeight : RESULT.button.height;
  const buttonY = card.y + height - (compact ? RESULT.button.compactBottom : RESULT.button.bottom) - buttonHeight;
  const contentBottom = buttonY - RESULT.gap;

  const leftWidth = width * RESULT.left;
  const middle = card.x + leftWidth / 2 + padding / 2;
  const { content } = RESULT;
  const k = Math.min(1, (contentBottom - card.y) / content.height, leftWidth / content.width);
  const rowsX = card.x + leftWidth + padding;
  const rowsWidth = width - leftWidth - 2 * padding;
  const { rows: R } = RESULT;
  const rowsTop = card.y + R.top;
  const rowHeight = Math.min(R.height, Math.floor((contentBottom - rowsTop - 2 * R.gap) / 3));

  const unit = (width - 2 * padding - 2 * padding) / 3;
  const span = 4 - result.length;
  let x = card.x + padding;
  const buttons = result.map((id, i) => {
    const columns = i === result.length - 1 ? span : 1;
    const buttonWidth = unit * columns + padding * (columns - 1);
    const button = { id, x, y: buttonY, width: buttonWidth, height: buttonHeight };
    x += buttonWidth + padding;
    return button;
  });

  return {
    card,
    title: { x: middle, y: card.y + content.title * k },
    stars: content.stars.map((dy, i) => ({
      x: middle + (i - 1) * content.dx * k,
      y: card.y + dy * k,
      radius: (content.radii[i] ?? 0) * k,
    })),
    score: { x: middle, y: card.y + content.score * k },
    scoreSize: Math.round(RESULT.scoreSize * k),
    rows: [0, 1, 2].map((i) => {
      const rect = { x: rowsX, y: rowsTop + i * (rowHeight + R.gap), width: rowsWidth, height: rowHeight };
      const centre = rect.y + rowHeight / 2;
      return {
        rect,
        star: { x: rect.x + R.star, y: centre },
        icon: { x: rect.x + R.icon, y: centre },
        text: { x: rect.x + R.text, y: centre },
        barText: { x: rect.x + R.barLeft, y: rect.y + rowHeight * RESULT.bar.text },
        barWrap: rowsWidth - R.barLeft - R.barTextRight,
        wrap: rowsWidth - R.text - R.markRoom,
        mark: { x: rect.x + rowsWidth - R.mark, y: centre },
        bar: {
          x: rect.x + R.barLeft,
          y: rect.y + rowHeight * RESULT.bar.at - RESULT.bar.height / 2,
          width: rowsWidth - R.barLeft - R.barRight,
          height: RESULT.bar.height,
        },
      };
    }),
    buttons,
    main: result.at(-1),
  };
};

// B4-dialog-trash: the deleting choice on the left, the safe one on the right
const CONFIRM = { width: 440, height: 206, title: 40, body: 78, button: 60, padding: 16, bottom: 24 } as const;

export const confirmLayout = (screen: Size, safeArea: Insets): ConfirmLayout => {
  const safe = floored(safeArea);
  const width = Math.min(CONFIRM.width, screen.width - safe.left - safe.right);
  const card = {
    x: safe.left + (screen.width - safe.left - safe.right - width) / 2,
    y: safe.top + (screen.height - safe.top - safe.bottom - CONFIRM.height) / 2,
    width,
    height: CONFIRM.height,
  };
  const buttonWidth = (width - 3 * CONFIRM.padding) / 2;
  const y = card.y + card.height - CONFIRM.bottom - CONFIRM.button;
  const at = (column: number): number => card.x + CONFIRM.padding + column * (buttonWidth + CONFIRM.padding);
  const centre = card.x + width / 2;
  return {
    card,
    title: { x: centre, y: card.y + CONFIRM.title },
    body: { x: centre, y: card.y + CONFIRM.body },
    buttons: [
      { id: 'confirm', x: at(0), y, width: buttonWidth, height: CONFIRM.button },
      { id: 'cancel', x: at(1), y, width: buttonWidth, height: CONFIRM.button },
    ],
  };
};

// the safe choice on the left, wearing it on the right; a short screen scales the card down
const REWARD = {
  width: 440,
  height: 280,
  title: 32,
  disc: { y: 112, radius: 54, pictureShare: 1.16 },
  // a world's slide stands where the disc would, as tall as it and wider
  previewRatio: 1.6,
  name: 184,
  button: 60,
  padding: 16,
  bottom: 20,
} as const;

export const rewardLayout = (screen: Size, safeArea: Insets, kind: ResultWindow['kind'] = 'reward'): RewardLayout => {
  const safe = floored(safeArea);
  const usable = { width: screen.width - safe.left - safe.right, height: screen.height - safe.top - safe.bottom };
  const k = Math.min(1, usable.height / REWARD.height);
  const width = Math.min(REWARD.width, usable.width);
  const height = REWARD.height * k;
  const card = { x: safe.left + (usable.width - width) / 2, y: safe.top + (usable.height - height) / 2, width, height };
  const centre = card.x + width / 2;
  const radius = REWARD.disc.radius * k;
  const disc = { x: centre, y: card.y + REWARD.disc.y * k, radius };
  const side = 2 * radius * REWARD.disc.pictureShare;
  const buttonHeight = REWARD.button * k;
  const buttonWidth = (width - 3 * REWARD.padding) / 2;
  const y = card.y + height - REWARD.bottom * k - buttonHeight;
  const at = (column: number): number => card.x + REWARD.padding + column * (buttonWidth + REWARD.padding);
  return {
    card,
    title: { x: centre, y: card.y + REWARD.title * k },
    disc,
    picture: { x: disc.x - side / 2, y: disc.y - side / 2, width: side, height: side },
    preview: {
      x: centre - radius * REWARD.previewRatio,
      y: disc.y - radius,
      width: 2 * radius * REWARD.previewRatio,
      height: 2 * radius,
    },
    name: { x: centre, y: card.y + REWARD.name * k },
    buttons: [
      { id: 'later', x: at(0), y, width: buttonWidth, height: buttonHeight },
      { id: kind === 'world' ? 'go' : 'wear', x: at(1), y, width: buttonWidth, height: buttonHeight },
    ],
  };
};

export const LABEL_ICON = { width: 24, gap: 10, margin: 8 } as const;

// an icon and its label centred together on a button; the label width is only known once the text is set.
// On a button too narrow for both, as on the smallest phones, the label goes alone so it stays readable
export const iconLabel = (
  { x, y, width }: Rect,
  labelWidth: number,
): { readonly icon: Point | undefined; readonly label: Point } => {
  const centre = { x: x + width / 2, y };
  const group = LABEL_ICON.width + LABEL_ICON.gap + labelWidth;
  if (group + 2 * LABEL_ICON.margin > width) return { icon: undefined, label: centre };
  const left = centre.x - group / 2;
  return {
    icon: { x: left + LABEL_ICON.width / 2, y },
    label: { x: left + LABEL_ICON.width + LABEL_ICON.gap + labelWidth / 2, y },
  };
};

export const buttonLayout = (
  screen: FlowState['screen'],
  size: Size,
  safeArea: Insets,
  { confirming = false, window, pieces = ALL_PIECES, result = RESULT_BUTTONS }: ButtonSet = {},
): readonly Button[] => {
  if (screen === 'playing') return [];
  if (window) return rewardLayout(size, safeArea, window).buttons;
  if (screen === 'score') return cardLayout(size, safeArea, result).buttons;
  if (confirming) return confirmLayout(size, safeArea).buttons;
  const hud = hudLayout(size, safeArea, pieces);
  return [...hud.barButtons, hud.back];
};

// B4-build and the ride show the world behind the goal pills, so only building keeps a bar, the bottom one
export const hudStrips = (screen: FlowState['screen'], { bottomBar }: HudLayout): readonly Rect[] =>
  screen === 'build' ? [bottomBar] : [];

const PILLS_OUTLINE = 2;
const CUE_CLEARANCE = 4;

/** The highest an effect word may reach: under the row of goal pills, in every phase of a ride. */
export const cueTop = (goals: Rect): number => goals.y + goals.height + PILLS_OUTLINE + CUE_CLEARANCE;

/** The rectangle around a row of pills, outlines included; undefined with no pills. */
export const pillsBounds = (pills: readonly GoalPill[]): Rect | undefined => {
  const first = pills[0];
  const last = pills.at(-1);
  if (!first || !last) return undefined;
  return {
    x: first.rect.x - PILLS_OUTLINE,
    y: first.rect.y - PILLS_OUTLINE,
    width: last.rect.x + last.rect.width - first.rect.x + 2 * PILLS_OUTLINE,
    height: first.rect.height + 2 * PILLS_OUTLINE,
  };
};

// the top row stays clear on every screen (the pills and the back button live there), so the frame holds from building to the ride;
// only the bottom bar is gone once the ride starts, and the camera eases over that difference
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

export const containsPoint = ({ x, y, width, height }: Rect, p: Point): boolean =>
  p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;

export const hitButton = (buttons: readonly Button[], { x, y }: Point): ButtonId | undefined =>
  buttons.find((b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height)?.id;

export interface HeaderLayout {
  readonly back: Rect;
  /** Room for the title pill; the pill itself is as wide as its text needs. */
  readonly title: Rect;
  readonly total: Rect;
}

export interface HomeLayout {
  /** Where the two title lines start, already turned by `TITLE.angle`. */
  readonly title: readonly Point[];
  readonly titleSizes: readonly number[];
  readonly titleBox: Rect;
  readonly play: Rect;
  readonly playIcon: Point;
  readonly playLabel: Rect;
  readonly playText: Point;
  /** The part of the screen the showcase slide is fitted into, standing on `horizon`. */
  readonly stage: Rect;
  readonly horizon: number;
}

export interface MenuGridLayout {
  readonly header: HeaderLayout;
  readonly slots: readonly Rect[];
  readonly gap: number;
}

export interface PagerLayout {
  readonly prev: Rect;
  readonly next: Rect;
  /** One per page, centred between the arrows. */
  readonly dots: readonly Point[];
}

export interface WorldMapLayout extends MenuGridLayout {
  /** Only when the cards do not fit one page; then there are always `CARDS_PER_PAGE` slots. */
  readonly pager?: PagerLayout;
}

export const PAGER = {
  arrow: MIN_TARGET,
  arrowAt: 92,
  above: 8,
  pitch: 22,
  dot: { current: 8, other: 6, line: 2.5 },
  clearance: 4,
} as const;

// the backdrop's horizon sits this far above the bottom edge on every menu screen
export const MENU_HORIZON_DP = 40;
const PILL_HEIGHT = 40;
const TOTAL_WIDTH = 112;
// the cards keep this far below the lip of the back button
export const HEADER_GAP = 12;
const WORLD_CARD_MAX = { width: 236, height: 260 };
const WORLD_GAP = { roomy: 26, tight: 16 } as const;
const LEVEL_CARD_MAX = { width: 128, height: 124 };
const LEVEL_COLUMNS = 5;
export const LEVEL_GAP = 18;
// how far the cards keep off the grass line of the backdrop
const GRASS_CLEARANCE = { worlds: 18, levels: 6 } as const;

// the title block is drawn for an 844 dp wide screen and scaled down on narrower ones
export const TITLE = { designWidth: 844, sizes: [74, 62], lineGap: 62, width: 300, angle: -4 } as const;
const TITLE_X = 0.035;
const TITLE_Y = 0.24;
const PLAY = { x: 0.04, y: 0.56, width: 232, tightWidth: 208, tightBelow: 700, height: 80, icon: 0.27, label: 0.61 };
const PLAY_ICON_ROOM = 22;
const STAGE_X = 0.4;
const STAGE_GAP = 12;

export const headerLayout = (screen: Size, safe: Insets): HeaderLayout => {
  const back = { x: safe.left, y: safe.top, width: TOP_ROW_HEIGHT, height: TOP_ROW_HEIGHT };
  const pillY = safe.top + (TOP_ROW_HEIGHT - PILL_HEIGHT) / 2;
  const total = { x: screen.width - safe.right - TOTAL_WIDTH, y: pillY, width: TOTAL_WIDTH, height: PILL_HEIGHT };
  const left = back.x + back.width + MENU_GAP;
  return { back, total, title: { x: left, y: pillY, width: total.x - MENU_GAP - left, height: PILL_HEIGHT } };
};

export const homeLayout = (screen: Size, safeArea: Insets): HomeLayout => {
  const safe = floored(safeArea);
  const k = Math.min(1, screen.width / TITLE.designWidth);
  const titleSizes = TITLE.sizes.map((size) => Math.round(size * k));
  const radians = (TITLE.angle * Math.PI) / 180;
  const tall = screen.height - safe.top - safe.bottom;
  const origin = { x: safe.left + screen.width * TITLE_X, y: safe.top + tall * TITLE_Y };
  const lineGap = TITLE.lineGap * k;
  const title = [origin, { x: origin.x - lineGap * Math.sin(radians), y: origin.y + lineGap * Math.cos(radians) }];
  const width = screen.width < PLAY.tightBelow ? PLAY.tightWidth : PLAY.width;
  const play = {
    x: safe.left + screen.width * PLAY.x,
    y: safe.top + tall * PLAY.y,
    width,
    height: PLAY.height,
  };
  const horizon = screen.height - MENU_HORIZON_DP;
  const stageX = Math.max(screen.width * STAGE_X, origin.x + TITLE.width * k + STAGE_GAP, play.x + width + STAGE_GAP);
  const labelX = play.x + width * PLAY.icon + PLAY_ICON_ROOM;
  return {
    title,
    titleSizes,
    titleBox: { x: safe.left, y: safe.top, width: stageX - safe.left, height: play.y - safe.top },
    play,
    playIcon: { x: play.x + width * PLAY.icon, y: play.y + play.height / 2 },
    playLabel: { x: labelX, y: play.y, width: play.x + width - labelX, height: play.height },
    playText: { x: play.x + width * PLAY.label, y: play.y + play.height / 2 },
    stage: { x: stageX, y: safe.top, width: screen.width - safe.right - stageX, height: horizon - safe.top },
    horizon,
  };
};

interface GridSpec {
  readonly count: number;
  readonly columns: number;
  readonly max: Size;
  readonly gap: (width: number) => number;
  /** The lowest point the cards and their lips may reach. */
  readonly bottom: number;
}

const aboveGrass = (screen: Size, safeArea: Insets, clearance: number): number =>
  Math.min(screen.height - MENU_HORIZON_DP - clearance, screen.height - floored(safeArea).bottom);

// the grid keeps the same margin on both sides of the screen, so the wider safe inset decides it
const gridLayout = (
  screen: Size,
  safeArea: Insets,
  { count, columns, max, gap: gapOf, bottom }: GridSpec,
): MenuGridLayout => {
  const safe = floored(safeArea);
  const header = headerLayout(screen, safe);
  const rows = Math.ceil(count / columns);
  const shown = Math.max(1, Math.min(count, columns));
  const top = header.back.y + header.back.height + UI.lip + HEADER_GAP;
  const side = Math.max(safe.left, safe.right);
  const usable = screen.width - 2 * side;
  const gap = gapOf(usable);
  const width = Math.min(max.width, (usable - (shown - 1) * gap) / shown);
  const height = Math.min(max.height, (bottom - top - rows * UI.lip - (rows - 1) * gap) / rows);
  const left = (screen.width - (shown * width + (shown - 1) * gap)) / 2;
  const slots = Array.from({ length: count }, (_, i) => ({
    x: left + (i % columns) * (width + gap),
    y: top + Math.floor(i / columns) * (height + UI.lip + gap),
    width,
    height,
  }));
  return { header, slots, gap };
};

const worldRow = (screen: Size, safeArea: Insets, count: number, bottom: number): MenuGridLayout =>
  gridLayout(screen, safeArea, {
    count,
    columns: Math.max(1, count),
    max: WORLD_CARD_MAX,
    gap: (usable) =>
      count * WORLD_CARD_MAX.width + (count - 1) * WORLD_GAP.roomy <= usable ? WORLD_GAP.roomy : WORLD_GAP.tight,
    bottom,
  });

/** Arrows `arrowAt` either side of `centre`, with a dot for each page between them. */
export const pagerLayout = (centre: number, top: number, pages: number, arrowAt: number): PagerLayout => {
  const { arrow, dot, clearance } = PAGER;
  const at = (x: number): Rect => ({ x: x - arrow / 2, y: top, width: arrow, height: arrow });
  // how far from the middle a dot may stand and still keep clear of the arrows
  const reach = arrowAt - arrow / 2 - dot.current - dot.line / 2 - clearance;
  const pitch = Math.min(PAGER.pitch, (2 * reach) / (pages - 1));
  return {
    prev: at(centre - arrowAt),
    next: at(centre + arrowAt),
    dots: Array.from({ length: pages }, (_, i) => ({ x: centre + (i - (pages - 1) / 2) * pitch, y: top + arrow / 2 })),
  };
};

export const worldMapLayout = (screen: Size, safeArea: Insets, count: number): WorldMapLayout => {
  if (count <= CARDS_PER_PAGE)
    return worldRow(screen, safeArea, count, aboveGrass(screen, safeArea, GRASS_CLEARANCE.worlds));
  const pagerTop = screen.height - floored(safeArea).bottom - UI.lip - PAGER.arrow;
  return {
    ...worldRow(screen, safeArea, CARDS_PER_PAGE, pagerTop - PAGER.above),
    pager: pagerLayout(screen.width / 2, pagerTop, mapPageCount(count), PAGER.arrowAt),
  };
};

export const levelSelectLayout = (screen: Size, safeArea: Insets, count: number): MenuGridLayout =>
  gridLayout(screen, safeArea, {
    count,
    columns: LEVEL_COLUMNS,
    max: LEVEL_CARD_MAX,
    gap: () => LEVEL_GAP,
    bottom: aboveGrass(screen, safeArea, GRASS_CLEARANCE.levels),
  });
