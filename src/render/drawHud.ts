import type { Outcome, PieceKind, Point } from '../core';
import { vectors, type Gfx } from './draw';
import { PALETTE } from './theme';
import type { ButtonId } from './utils/flow';
import { BUTTON_ICONS, type IconId } from './utils/icons';
import type { Button, CardLayout, ConfirmLayout, Rect } from './utils/layout';
import { pieceIcon } from './utils/pieceIcon';
import type { Size } from './utils/view';

const RADIUS = 14;
const PANEL_ALPHA = 0.75;
const BACKDROP_ALPHA = 0.55;
const DISABLED_ALPHA = 0.3;
const ICON_SIZE = 48;

const FILLS: Partial<Record<ButtonId, number>> = { ride: PALETTE.go, clear: PALETTE.muted };

export interface ButtonLook {
  readonly isDimmed: (id: ButtonId) => boolean;
  readonly pressed: ButtonId | undefined;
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

const drawPiece = (gfx: Gfx, kind: PieceKind, { x, y }: Point, alpha: number): void => {
  const points = pieceIcon(kind, ICON_SIZE).map((p) => ({ x: x + p.x - ICON_SIZE / 2, y: y + p.y - ICON_SIZE / 2 }));
  gfx.lineStyle(6, PALETTE.track, alpha).strokePoints(vectors(points));
  gfx.fillStyle(PALETTE.ink, alpha);
  for (const end of [...points.slice(0, 1), ...points.slice(-1)]) gfx.fillCircle(end.x, end.y, 4);
};

const drawIcon = (gfx: Gfx, icon: IconId, centre: Point, alpha: number): void => {
  const { x, y } = centre;
  switch (icon) {
    case 'play':
      polygon(gfx, centre, PALETTE.surface, alpha, [
        [-15, -23],
        [23, 0],
        [-15, 23],
      ]);
      return;
    case 'arrow-left':
      gfx.lineStyle(8, PALETTE.ink, alpha).lineBetween(x - 4, y, x + 20, y);
      polygon(gfx, centre, PALETTE.ink, alpha, [
        [-22, 0],
        [-2, -16],
        [-2, 16],
      ]);
      return;
    case 'trash':
      gfx.lineStyle(5, PALETTE.surface, alpha).lineBetween(x - 15, y - 12, x + 15, y - 12);
      gfx.lineBetween(x - 5, y - 12, x - 5, y - 19).lineBetween(x + 5, y - 12, x + 5, y - 19);
      gfx.lineBetween(x - 5, y - 19, x + 5, y - 19);
      polygon(gfx, centre, PALETTE.surface, alpha, [
        [-11, -7],
        [11, -7],
        [8, 19],
        [-8, 19],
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
    case 'hammer':
      gfx.lineStyle(7, PALETTE.ink, alpha).lineBetween(x - 14, y + 16, x + 4, y - 2);
      polygon(gfx, centre, PALETTE.track, alpha, [
        [-6, -12],
        [4, -22],
        [22, -4],
        [12, 6],
      ]);
      return;
    case 'loop':
      gfx.lineStyle(5, PALETTE.go, alpha).beginPath();
      gfx.arc(x, y, 13, 0, Math.PI * 1.5).strokePath();
      polygon(gfx, centre, PALETTE.go, alpha, [
        [0, -22],
        [13, -13],
        [0, -4],
      ]);
      return;
    default:
      drawPiece(gfx, icon, centre, alpha);
  }
};

export const drawButtons = (
  gfx: Gfx,
  buttons: readonly Button[],
  { isDimmed, pressed }: ButtonLook,
  icons: Partial<Record<ButtonId, Point>> = {},
): void => {
  for (const { id, x, y, width, height } of buttons) {
    const alpha = isDimmed(id) ? DISABLED_ALPHA : 1;
    const fill = FILLS[id] ?? PALETTE.surface;
    gfx.fillStyle(id === pressed ? PALETTE.head : fill, alpha).fillRoundedRect(x, y, width, height, RADIUS);
    gfx.lineStyle(2, PALETTE.ink, alpha).strokeRoundedRect(x, y, width, height, RADIUS);
    drawIcon(gfx, BUTTON_ICONS[id], icons[id] ?? { x: x + width / 2, y: y + height / 2 }, alpha);
  }
};

const drawOutcome = (gfx: Gfx, outcome: Outcome, centre: Point): void => {
  const { x, y } = centre;
  switch (outcome) {
    case 'finished':
      polygon(gfx, centre, PALETTE.star, 1, [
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
      ]);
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

const drawModal = (gfx: Gfx, screen: Size, { x, y, width, height }: Rect): void => {
  gfx.fillStyle(PALETTE.ink, BACKDROP_ALPHA).fillRect(0, 0, screen.width, screen.height);
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(x, y, width, height, RADIUS);
};

export const drawCard = (gfx: Gfx, screen: Size, { card }: CardLayout, result: Outcome, icon: Point): void => {
  drawModal(gfx, screen, card);
  drawOutcome(gfx, result, icon);
};

export const drawConfirm = (gfx: Gfx, screen: Size, { card }: ConfirmLayout): void => {
  drawModal(gfx, screen, card);
};
