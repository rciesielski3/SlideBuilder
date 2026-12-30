import type { Theme } from '../content/themes';
import type { Goal, PieceKind, Point } from '../core';
import { vectors, type Gfx } from './draw';
import { jointColour, PALETTE, UI } from './theme';
import { drawDialog } from './ui/dialog';
import { drawFace, faceColour, faded } from './ui/face';
import { drawBack, drawBar, drawPill, drawStar } from './ui/marks';
import { mix } from './utils/colour';
import type { ButtonId } from './utils/flow';
import type { GoalView, Result, ResultRow } from './utils/hud';
import { BUTTON_ICONS, type IconId } from './utils/icons';
import {
  CHECK_SHAPE,
  EDIT_SHAPE,
  GOAL_ICON_SCALE,
  GOAL_SHAPES,
  GRID_SHAPE,
  PLAY_SHAPE,
  TRASH_SHAPE,
  UNDO_SHAPE,
  type Shape,
} from './utils/iconShapes';
import type { Button, CardLayout, ConfirmLayout, GoalPill, HudLayout, Rect, ResultRowLayout } from './utils/layout';
import { offsetLine, pieceIcon, tiesOf, type Ties } from './utils/pieceIcon';
import type { Size } from './utils/view';

const ICON_SIZE = 48;
// the Next button carries the Ride triangle at the size of its label
const ICON_SCALE: Partial<Record<ButtonId, number>> = { next: 0.6 };
const PILL_STAR = 11;
const ROW = { radius: 14, line: 2, star: 10, ring: 9, ringLine: 3 } as const;

const FILLS: Partial<Record<ButtonId, number>> = {
  ride: PALETTE.go,
  clear: PALETTE.danger,
  undo: PALETTE.undo,
  confirm: PALETTE.danger,
  cancel: PALETTE.go,
};

export type TrackColours = Pick<Theme, 'slide' | 'stripes' | 'joint' | 'rail'>;

export const DEFAULT_TRACK: TrackColours = { slide: PALETTE.track };

export interface ButtonLook {
  readonly isDimmed: (id: ButtonId) => boolean;
  readonly pressed: ButtonId | undefined;
  // the track of the world, for the piece icons
  readonly track: TrackColours;
  // the main action of a result is green whichever button it is
  readonly main?: ButtonId | undefined;
}

export const drawStrips = (gfx: Gfx, strips: readonly Rect[]): void => {
  gfx.fillStyle(PALETTE.strip, 1);
  for (const { x, y, width, height } of strips) gfx.fillRect(x, y, width, height);
};

const PIECE_OUTLINE = 12;
const PIECE_WIDTH = 7.5;
const PIECE_SHEEN = { width: 1.8, lift: 1.6, mix: 0.5 };

// `size` is the box of the drawing; `striped` and `dot` are for a striped track, its width and the radius of a
// connector; `rail` is for a rail: its outlined and light widths and its ties
interface PieceSize {
  readonly size: number;
  readonly striped: number;
  readonly dot: number;
  readonly rail: { readonly width: number; readonly core: number; readonly lift: number; readonly ties: Ties };
}

const BUTTON_PIECE: PieceSize = {
  size: ICON_SIZE,
  striped: 10,
  dot: 5,
  rail: { width: 8, core: 4, lift: 2, ties: { pitch: 10.5, width: 4, depth: 8, ink: 1.5 } },
};
const COUNT_PIECE: PieceSize = {
  size: 26,
  striped: 8,
  dot: 3.6,
  rail: { width: 6, core: 2.8, lift: 1.5, ties: { pitch: 7, width: 2.5, depth: 6, ink: 1 } },
};
// the light rail of the track would be lost on a white button
const ICON_RAIL_SHADE = 0.14;
const STRIPED = { outline: 4, overlap: 0.3, dotOutline: 2 } as const;

// a disabled piece is blended into the bar like the button behind it, because its outline would show through a translucent line
const drawPiece = (
  gfx: Gfx,
  kind: PieceKind,
  { x, y }: Point,
  track: TrackColours,
  dimmed: boolean,
  { size, striped, dot, rail }: PieceSize = BUTTON_PIECE,
): void => {
  const at = pieceIcon(kind, size).map((p) => ({ x: x + p.x - size / 2, y: y + p.y - size / 2 }));
  const points = vectors(at);
  const tone = (c: number): number => (dimmed ? faded(c) : c);
  const { slide, stripes } = track;
  if (track.rail) {
    const { ink } = rail.ties;
    for (const tie of tiesOf(at, rail.ties)) {
      gfx.fillStyle(tone(PALETTE.ink), 1).fillRect(tie.x - ink, tie.y, tie.width + ink * 2, tie.height + ink);
      gfx.fillStyle(tone(track.rail.sleeper), 1).fillRect(tie.x, tie.y, tie.width, tie.height);
    }
    const line = vectors(at.map((p) => ({ x: p.x, y: p.y - rail.lift })));
    gfx.lineStyle(rail.width, tone(PALETTE.ink), 1).strokePoints(line);
    gfx.lineStyle(rail.core, tone(mix(slide, PALETTE.ink, ICON_RAIL_SHADE)), 1).strokePoints(line);
    return;
  }
  if (!stripes) {
    gfx.lineStyle(PIECE_OUTLINE, tone(PALETTE.ink), 1).strokePoints(points);
    gfx.lineStyle(PIECE_WIDTH, tone(slide), 1).strokePoints(points);
    gfx
      .lineStyle(PIECE_SHEEN.width, tone(mix(slide, PALETTE.surface, PIECE_SHEEN.mix)), 1)
      .strokePoints(vectors(at.map((p) => ({ x: p.x, y: p.y - PIECE_SHEEN.lift }))));
    return;
  }
  gfx.lineStyle(striped + STRIPED.outline, tone(PALETTE.ink), 1).strokePoints(points);
  const ends = [...at.slice(0, 1), ...at.slice(-1)];
  // Phaser strokes have no round caps, so the ink goes round each end on its own
  gfx.fillStyle(tone(PALETTE.ink), 1);
  for (const end of ends) gfx.fillCircle(end.x, end.y, (striped + STRIPED.outline) / 2);
  const band = striped / stripes.length;
  stripes.forEach((colour, i) => {
    const line = offsetLine(at, (i + 0.5) * band - striped / 2);
    gfx.lineStyle(band + STRIPED.overlap, tone(colour), 1).strokePoints(vectors(line));
  });
  for (const end of ends) {
    gfx.fillStyle(tone(jointColour(track)), 1).fillCircle(end.x, end.y, dot);
    gfx.lineStyle(STRIPED.dotOutline, tone(PALETTE.ink), 1).strokeCircle(end.x, end.y, dot);
  }
};

// a disabled icon is blended into the bar like its button, so the parts of one icon stay opaque and match the face behind
const drawShape = (
  gfx: Gfx,
  shape: Shape,
  { x, y }: Point,
  colour: number,
  scale = 1,
  dimmed = false,
  background: number = PALETTE.surface,
): void => {
  for (const part of shape) {
    const base = part.cutout ? background : (part.colour ?? colour);
    const tone = dimmed ? faded(base) : base;
    const at = (p: Point): Point => ({ x: x + p.x * scale, y: y + p.y * scale });
    switch (part.kind) {
      case 'line':
        gfx.lineStyle(part.width * scale, tone, 1).strokePoints(vectors(part.points.map(at)), part.closed);
        break;
      case 'fill':
        gfx.fillStyle(tone, 1).fillPoints(vectors(part.points.map(at)), true);
        break;
      case 'dot':
        gfx.fillStyle(tone, 1).fillCircle(x + part.at.x * scale, y + part.at.y * scale, part.radius * scale);
    }
  }
};

export const drawIcon = (
  gfx: Gfx,
  icon: IconId,
  centre: Point,
  dimmed = false,
  track: TrackColours = DEFAULT_TRACK,
  background: number = PALETTE.surface,
  scale = 1,
): void => {
  switch (icon) {
    case 'play':
      drawShape(gfx, PLAY_SHAPE, centre, PALETTE.goIcon, scale, dimmed);
      return;
    case 'undo':
      drawShape(gfx, UNDO_SHAPE, centre, PALETTE.ink, 1, dimmed);
      return;
    case 'trash':
      drawShape(gfx, TRASH_SHAPE, centre, PALETTE.ink, 1, dimmed, background);
      return;
    case 'grid':
      drawShape(gfx, GRID_SHAPE, centre, PALETTE.ink, scale, dimmed);
      return;
    case 'edit':
      drawShape(gfx, EDIT_SHAPE, centre, PALETTE.ink, scale, dimmed);
      return;
    case 'check':
      drawShape(gfx, CHECK_SHAPE, centre, PALETTE.check, scale, dimmed);
      return;
    case 'back':
      drawBack(gfx, centre);
      return;
    default:
      drawPiece(gfx, icon, centre, track, dimmed);
  }
};

// a button whose icon sits beside its label gets the icon centre from the label it was laid out with; null leaves the label alone
export const drawButtons = (
  gfx: Gfx,
  buttons: readonly Button[],
  { isDimmed, pressed, track, main }: ButtonLook,
  icons: Partial<Record<ButtonId, Point | null>> = {},
): void => {
  for (const { id, x, y, width, height } of buttons) {
    const dimmed = isDimmed(id);
    const state = dimmed ? 'disabled' : id === pressed ? 'pressed' : 'active';
    const fill = id === main ? PALETTE.go : (FILLS[id] ?? PALETTE.surface);
    drawFace(gfx, { x, y, width, height }, fill, state);
    const icon = BUTTON_ICONS[id];
    const placed = icons[id];
    if (!icon || placed === null) continue;
    const centre = placed ?? { x: x + width / 2, y: y + height / 2 };
    const at = state === 'pressed' ? { x: centre.x, y: centre.y + UI.press.shift } : centre;
    drawIcon(gfx, icon, at, dimmed, track, faceColour(fill, state), ICON_SCALE[id]);
  }
};

export const drawGoalIcon = (gfx: Gfx, goal: Goal, centre: Point): void => {
  drawShape(gfx, GOAL_SHAPES[goal.type], centre, PALETTE.ink, GOAL_ICON_SCALE);
};

// B4-build: an earned goal is a yellow pill with a full star; the score goal has no icon besides its star
export const drawGoalPills = (gfx: Gfx, pills: readonly GoalPill[], goals: readonly GoalView[]): void => {
  pills.forEach((pill, i) => {
    const view = goals[i];
    if (!view) return;
    drawPill(gfx, pill.rect, view.earned ? PALETTE.goalEarned : PALETTE.surface);
    drawStar(gfx, pill.star, view.earned, PILL_STAR);
    if (pill.icon) drawGoalIcon(gfx, view.goal, pill.icon);
  });
};

// orange once the budget is used up, as in B4-build-full
export const drawCountPill = (gfx: Gfx, { count, countIcon }: HudLayout, full: boolean, track: TrackColours): void => {
  drawPill(gfx, count, full ? PALETTE.full : PALETTE.surface);
  drawPiece(gfx, 'straight', countIcon, track, false, COUNT_PIECE);
};

const drawRow = (gfx: Gfx, row: ResultRowLayout, goal: Goal, view: ResultRow): void => {
  const { x, y, width, height } = row.rect;
  gfx.fillStyle(view.next ? PALETTE.goalEarned : PALETTE.strip, 1).fillRoundedRect(x, y, width, height, ROW.radius);
  if (view.next) gfx.lineStyle(ROW.line, PALETTE.ink, 1).strokeRoundedRect(x, y, width, height, ROW.radius);
  drawStar(gfx, row.star, view.starred, ROW.star);
  if (goal.type !== 'minScore') drawGoalIcon(gfx, goal, row.icon);
  if (view.bar) {
    drawBar(gfx, row.bar, view.bar.fraction, view.bar.near ? PALETTE.near : PALETTE.lockedBar, PALETTE.ink);
    return;
  }
  if (view.met) drawIcon(gfx, 'check', row.mark);
  else gfx.lineStyle(ROW.ringLine, PALETTE.lockedBar, 1).strokeCircle(row.mark.x, row.mark.y, ROW.ring);
};

// one group of stars, then a row per goal with the star it gives and a check or an empty ring
export const drawCard = (gfx: Gfx, screen: Size, layout: CardLayout, result: Result, goals: readonly Goal[]): void => {
  drawDialog(gfx, screen, layout.card);
  layout.stars.forEach((star, i) => {
    drawStar(gfx, star, i < result.stars, star.radius);
  });
  layout.rows.forEach((row, i) => {
    const goal = goals[i];
    const view = result.rows[i];
    if (goal && view) drawRow(gfx, row, goal, view);
  });
  for (const { x, y, width, height } of layout.banners) {
    gfx.fillStyle(PALETTE.star, 1).fillRoundedRect(x, y, width, height, height / 2);
  }
};

export const drawConfirm = (gfx: Gfx, screen: Size, { card }: ConfirmLayout): void => {
  drawDialog(gfx, screen, card);
};
