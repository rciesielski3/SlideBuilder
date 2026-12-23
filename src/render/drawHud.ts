import type { Goal, Outcome, PieceKind, Point } from '../core';
import { vectors, type Gfx } from './draw';
import { PALETTE, UI } from './theme';
import { drawFace, faded } from './ui/face';
import { mix } from './utils/colour';
import type { ButtonId } from './utils/flow';
import { BUTTON_ICONS, type IconId } from './utils/icons';
import { PLAY_SHAPE, TRASH_SHAPE, UNDO_SHAPE, type Shape } from './utils/iconShapes';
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
const RADIUS = 14;
const PANEL_ALPHA = 0.75;
const BACKDROP_ALPHA = 0.55;
const DISABLED_ALPHA = UI.disabledStrength;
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
  gfx.fillStyle(PALETTE.surface, PANEL_ALPHA).fillRoundedRect(x, y, width, height, RADIUS);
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

const drawShape = (gfx: Gfx, shape: Shape, { x, y }: Point, colour: number, alpha: number): void => {
  for (const part of shape) {
    const tone = part.colour ?? colour;
    const at = (p: Point): Point => ({ x: x + p.x, y: y + p.y });
    switch (part.kind) {
      case 'line':
        gfx.lineStyle(part.width, tone, alpha).strokePoints(vectors(part.points.map(at)), part.closed);
        break;
      case 'fill':
        gfx.fillStyle(tone, alpha).fillPoints(vectors(part.points.map(at)), true);
        break;
      case 'dot':
        gfx.fillStyle(tone, alpha).fillCircle(x + part.at.x, y + part.at.y, part.radius);
    }
  }
};

export const drawIcon = (gfx: Gfx, icon: IconId, centre: Point, alpha: number, slide: number = PALETTE.track): void => {
  const { x, y } = centre;
  switch (icon) {
    case 'play':
      drawShape(gfx, PLAY_SHAPE, centre, PALETTE.goIcon, alpha);
      return;
    case 'undo':
      drawShape(gfx, UNDO_SHAPE, centre, PALETTE.ink, alpha);
      return;
    case 'trash':
      drawShape(gfx, TRASH_SHAPE, centre, PALETTE.ink, alpha);
      return;
    case 'arrow-left':
      gfx.lineStyle(8, PALETTE.ink, alpha).lineBetween(x - 4, y, x + 20, y);
      polygon(gfx, centre, PALETTE.ink, alpha, [
        [-22, 0],
        [-2, -16],
        [-2, 16],
      ]);
      return;
    case 'check':
      gfx.lineStyle(8, PALETTE.go, alpha).lineBetween(x - 14, y + 2, x - 4, y + 12);
      gfx.lineBetween(x - 4, y + 12, x + 16, y - 12);
      return;
    case 'cross':
      gfx.lineStyle(8, PALETTE.ink, alpha);
      gfx.lineBetween(x - 12, y - 12, x + 12, y + 12).lineBetween(x - 12, y + 12, x + 12, y - 12);
      return;
    default:
      drawPiece(gfx, icon, centre, slide, alpha < 1);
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
    drawFace(
      gfx,
      { x, y, width, height },
      FILLS[id] ?? PALETTE.surface,
      dimmed ? 'disabled' : id === pressed ? 'pressed' : 'active',
    );
    const icon = BUTTON_ICONS[id];
    if (icon)
      drawIcon(gfx, icon, icons[id] ?? { x: x + width / 2, y: y + height / 2 }, dimmed ? DISABLED_ALPHA : 1, slide);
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

export const drawModal = (gfx: Gfx, screen: Size, { x, y, width, height }: Rect): void => {
  gfx.fillStyle(PALETTE.ink, BACKDROP_ALPHA).fillRect(0, 0, screen.width, screen.height);
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(x, y, width, height, RADIUS);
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
  drawModal(gfx, screen, card);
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
  drawModal(gfx, screen, card);
};

export const drawGoalIcon = (gfx: Gfx, goal: Goal, centre: Point): void => {
  const { x, y } = centre;
  gfx.lineStyle(3, PALETTE.ink, 1);
  switch (goal.type) {
    case 'finish':
      gfx.lineBetween(x - 6, y - 10, x - 6, y + 10);
      polygon(gfx, centre, PALETTE.ink, 1, [
        [-6, -10],
        [10, -5],
        [-6, 0],
      ]);
      return;
    case 'minHops':
      gfx.beginPath();
      gfx.arc(x, y + 6, 10, Math.PI, 0).strokePath();
      return;
    case 'minTopSpeed':
      gfx.lineBetween(x - 10, y - 7, x - 2, y).lineBetween(x - 2, y, x - 10, y + 7);
      gfx.lineBetween(x + 1, y - 7, x + 9, y).lineBetween(x + 9, y, x + 1, y + 7);
      return;
    case 'landOnFeet':
      gfx.fillStyle(PALETTE.ink, 1);
      for (const dx of [-8, 2]) gfx.fillRect(x + dx, y - 3, 6, 12);
      return;
    case 'maxTime':
      gfx.strokeCircle(x, y, 10);
      gfx.lineBetween(x, y, x, y - 6).lineBetween(x, y, x + 5, y);
      return;
    case 'minScore':
      polygon(
        gfx,
        centre,
        PALETTE.star,
        1,
        STAR.map(([dx, dy]): [number, number] => [dx * 0.55, dy * 0.55]),
      );
  }
};
