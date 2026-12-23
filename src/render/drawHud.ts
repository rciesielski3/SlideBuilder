import type { Goal, Outcome, PieceKind, Point } from '../core';
import { vectors, type Gfx } from './draw';
import { PALETTE, UI } from './theme';
import { drawDialog } from './ui/dialog';
import { drawFace, faceColour, faded } from './ui/face';
import { mix } from './utils/colour';
import type { ButtonId } from './utils/flow';
import { BUTTON_ICONS, type IconId } from './utils/icons';
import { GOAL_ICON_SCALE, GOAL_SHAPES, PLAY_SHAPE, TRASH_SHAPE, UNDO_SHAPE, type Shape } from './utils/iconShapes';
import type { Button, CardLayout, ConfirmLayout, Rect } from './utils/layout';
import { pieceIcon } from './utils/pieceIcon';
import type { Size } from './utils/view';

const STAR: [number, number][] = [
  [0, -20],
  [5, -7],
  [19, -6],
  [8, 3],
  [12, 17],
  [0, 9],
  [-12, 17],
  [-8, 3],
  [-19, -6],
  [-5, -7],
];
const STAR_SCALE = 0.75;
const RING_RADIUS = 7;
const ICON_SIZE = 48;

const FILLS: Partial<Record<ButtonId, number>> = {
  ride: PALETTE.go,
  clear: PALETTE.danger,
  undo: PALETTE.undo,
};

export interface ButtonLook {
  readonly isDimmed: (id: ButtonId) => boolean;
  readonly pressed: ButtonId | undefined;
  // the slide colour of the world, for the piece icons
  readonly slide: number;
}

export const drawPanel = (gfx: Gfx, { x, y, width, height }: Rect): void => {
  gfx.fillStyle(PALETTE.surface, UI.panelAlpha).fillRoundedRect(x, y, width, height, UI.radius);
};

export const drawStrips = (gfx: Gfx, strips: readonly Rect[]): void => {
  gfx.fillStyle(PALETTE.strip, 1);
  for (const { x, y, width, height } of strips) gfx.fillRect(x, y, width, height);
};

const polygon = (gfx: Gfx, { x, y }: Point, colour: number, alpha: number, offsets: [number, number][]): void => {
  const points = offsets.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  gfx.fillStyle(colour, alpha).fillPoints(vectors(points), true);
};

const PIECE_OUTLINE = 12;
const PIECE_WIDTH = 7.5;
const PIECE_SHEEN = { width: 1.8, lift: 1.6, mix: 0.5 };

// a disabled piece is blended into the bar like the button behind it, because its outline would show through a translucent line
const drawPiece = (gfx: Gfx, kind: PieceKind, { x, y }: Point, colour: number, dimmed: boolean): void => {
  const at = pieceIcon(kind, ICON_SIZE).map((p) => ({ x: x + p.x - ICON_SIZE / 2, y: y + p.y - ICON_SIZE / 2 }));
  const points = vectors(at);
  const tone = (c: number): number => (dimmed ? faded(c) : c);
  gfx.lineStyle(PIECE_OUTLINE, tone(PALETTE.ink), 1).strokePoints(points);
  gfx.lineStyle(PIECE_WIDTH, tone(colour), 1).strokePoints(points);
  gfx
    .lineStyle(PIECE_SHEEN.width, tone(mix(colour, PALETTE.surface, PIECE_SHEEN.mix)), 1)
    .strokePoints(vectors(at.map((p) => ({ x: p.x, y: p.y - PIECE_SHEEN.lift }))));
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
  slide: number = PALETTE.track,
  background: number = PALETTE.surface,
): void => {
  const { x, y } = centre;
  const tone = (colour: number): number => (dimmed ? faded(colour) : colour);
  switch (icon) {
    case 'play':
      drawShape(gfx, PLAY_SHAPE, centre, PALETTE.goIcon, 1, dimmed);
      return;
    case 'undo':
      drawShape(gfx, UNDO_SHAPE, centre, PALETTE.ink, 1, dimmed);
      return;
    case 'trash':
      drawShape(gfx, TRASH_SHAPE, centre, PALETTE.ink, 1, dimmed, background);
      return;
    case 'arrow-left':
      gfx.lineStyle(8, tone(PALETTE.ink), 1).lineBetween(x - 4, y, x + 20, y);
      polygon(gfx, centre, tone(PALETTE.ink), 1, [
        [-22, 0],
        [-2, -16],
        [-2, 16],
      ]);
      return;
    case 'check':
      gfx.lineStyle(8, tone(PALETTE.go), 1).lineBetween(x - 14, y + 2, x - 4, y + 12);
      gfx.lineBetween(x - 4, y + 12, x + 16, y - 12);
      return;
    case 'cross':
      gfx.lineStyle(8, tone(PALETTE.ink), 1);
      gfx.lineBetween(x - 12, y - 12, x + 12, y + 12).lineBetween(x - 12, y + 12, x + 12, y - 12);
      return;
    default:
      drawPiece(gfx, icon, centre, slide, dimmed);
  }
};

export const drawButtons = (
  gfx: Gfx,
  buttons: readonly Button[],
  { isDimmed, pressed, slide }: ButtonLook,
  icons: Partial<Record<ButtonId, Point>> = {},
): void => {
  for (const { id, x, y, width, height } of buttons) {
    const dimmed = isDimmed(id);
    const state = dimmed ? 'disabled' : id === pressed ? 'pressed' : 'active';
    const fill = FILLS[id] ?? PALETTE.surface;
    drawFace(gfx, { x, y, width, height }, fill, state);
    const icon = BUTTON_ICONS[id];
    if (!icon) continue;
    const centre = icons[id] ?? { x: x + width / 2, y: y + height / 2 };
    const at = state === 'pressed' ? { x: centre.x, y: centre.y + UI.press.shift } : centre;
    drawIcon(gfx, icon, at, dimmed, slide, faceColour(fill, state));
  }
};

const drawOutcome = (gfx: Gfx, outcome: Outcome, centre: Point): void => {
  const { x, y } = centre;
  switch (outcome) {
    case 'finished':
      polygon(gfx, centre, PALETTE.star, 1, STAR);
      return;
    case 'flew-off':
      gfx.lineStyle(8, PALETTE.fail, 1);
      gfx.lineBetween(x - 14, y - 14, x + 14, y + 14).lineBetween(x - 14, y + 14, x + 14, y - 14);
      return;
    case 'stalled':
      gfx.fillStyle(PALETTE.ink, 1);
      for (const dx of [-12, 4]) gfx.fillRect(x + dx, y - 15, 8, 30);
      return;
    case 'timeout':
      gfx.lineStyle(4, PALETTE.ink, 1).strokeCircle(x, y, 17);
      gfx.lineBetween(x, y, x, y - 11).lineBetween(x, y, x + 9, y);
  }
};

export interface CardResult {
  readonly outcome: Outcome;
  readonly stars: number;
  readonly goals: readonly boolean[];
}

export const drawStar = (gfx: Gfx, { x, y }: Point, earned: boolean): void => {
  const offsets = STAR.map(([dx, dy]): [number, number] => [dx * STAR_SCALE, dy * STAR_SCALE]);
  if (earned) {
    polygon(gfx, { x, y }, PALETTE.star, 1, offsets);
    return;
  }
  const points = offsets.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  gfx.lineStyle(3, PALETTE.muted, 1).strokePoints(vectors(points), true);
};

const drawCheck = (gfx: Gfx, { x, y }: Point, met: boolean): void => {
  if (met) gfx.fillStyle(PALETTE.go, 1).fillCircle(x, y, RING_RADIUS);
  else gfx.lineStyle(3, PALETTE.muted, 1).strokeCircle(x, y, RING_RADIUS);
};

export const drawCard = (
  gfx: Gfx,
  screen: Size,
  { card, stars, checklist, banners }: CardLayout,
  result: CardResult,
  icon: Point,
): void => {
  drawDialog(gfx, screen, card);
  drawOutcome(gfx, result.outcome, icon);
  stars.forEach((centre, i) => {
    drawStar(gfx, centre, i < result.stars);
  });
  checklist.forEach(({ mark }, i) => {
    drawCheck(gfx, mark, result.goals[i] === true);
  });
  for (const { x, y, width, height } of banners) {
    gfx.fillStyle(PALETTE.star, 1).fillRoundedRect(x, y, width, height, height / 2);
  }
};

export const drawConfirm = (gfx: Gfx, screen: Size, { card }: ConfirmLayout): void => {
  drawDialog(gfx, screen, card);
};

export const drawGoalIcon = (gfx: Gfx, goal: Goal, centre: Point): void => {
  drawShape(gfx, GOAL_SHAPES[goal.type], centre, PALETTE.ink, GOAL_ICON_SCALE);
};
