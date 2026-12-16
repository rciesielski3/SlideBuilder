import * as Phaser from 'phaser';
import {
  boxCorners,
  groundYOf,
  RIDER_PARTS,
  RIDER_SHAPES,
  type PieceKind,
  type Point,
  type RagdollPose,
  type RiderPart,
  type TrackNode,
} from '../core';
import type { ButtonId } from './utils/flow';
import { BAR_HEIGHT, type Button } from './utils/layout';
import { pieceIcon } from './utils/pieceIcon';
import { TRACK_WIDTH_PX, trackStroke } from './utils/trackStroke';
import type { ViewTransform } from './utils/view';

const INK = 0x1d3557;
const TRACK_COLOUR = 0x457b9d;
const GROUND_COLOUR = 0x2a9d8f;
const TOWER_COLOUR = 0x8d99ae;
const BAR_COLOUR = 0xd8e8e4;
const BUTTON_COLOUR = 0xffffff;
const RIDE_COLOUR = 0x2a9d8f;
const DISABLED_ALPHA = 0.3;
const ICON_SIZE = 48;
const TOWER_WIDTH_M = 0.6;
const RUNG_SPACING_M = 1;

const PART_COLOURS: Readonly<Record<RiderPart, number>> = {
  torso: 0xff6b35,
  head: 0xf4a261,
  arm: 0xc44d24,
  leg: INK,
};

type Gfx = Phaser.GameObjects.Graphics;

const vectors = (points: readonly Point[]): Phaser.Math.Vector2[] =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y));

const onScreen = (view: ViewTransform, points: readonly Point[]): Phaser.Math.Vector2[] =>
  vectors(points.map(view.toScreen));

export const drawWorld = (gfx: Gfx, view: ViewTransform, nodes: readonly TrackNode[], screenWidth: number): void => {
  const start = nodes[0];
  if (!start) return;
  const groundY = groundYOf(nodes);
  const left = start.x - TOWER_WIDTH_M;
  gfx.lineStyle(4, TOWER_COLOUR, 1);
  for (const x of [left, start.x]) {
    gfx.strokePoints(
      onScreen(view, [
        { x, y: groundY },
        { x, y: start.y },
      ]),
    );
  }
  for (let y = start.y; y > groundY; y -= RUNG_SPACING_M) {
    gfx.strokePoints(
      onScreen(view, [
        { x: left, y },
        { x: start.x, y },
      ]),
    );
  }
  const ground = view.toScreen({ x: 0, y: groundY }).y;
  gfx.lineStyle(4, GROUND_COLOUR, 1).lineBetween(0, ground, screenWidth, ground);
  gfx.lineStyle(TRACK_WIDTH_PX, TRACK_COLOUR, 1).strokePoints(onScreen(view, trackStroke(nodes, view.scale)));
};

export const drawRider = (gfx: Gfx, view: ViewTransform, pose: RagdollPose): void => {
  for (const part of RIDER_PARTS) {
    const shape = RIDER_SHAPES[part];
    gfx.fillStyle(PART_COLOURS[part], 1);
    if (shape.kind === 'circle') {
      const centre = view.toScreen(pose[part]);
      gfx.fillCircle(centre.x, centre.y, shape.radius * view.scale);
    } else {
      gfx.fillPoints(onScreen(view, boxCorners(pose[part], shape.width, shape.height)), true);
    }
  }
};

const drawPiece = (gfx: Gfx, kind: PieceKind, { x, y }: Point, alpha: number): void => {
  const points = pieceIcon(kind, ICON_SIZE).map((p) => ({ x: x + p.x - ICON_SIZE / 2, y: y + p.y - ICON_SIZE / 2 }));
  gfx.lineStyle(6, TRACK_COLOUR, alpha).strokePoints(vectors(points));
  gfx.fillStyle(INK, alpha);
  for (const end of [...points.slice(0, 1), ...points.slice(-1)]) gfx.fillCircle(end.x, end.y, 4);
};

const drawIcon = (gfx: Gfx, id: ButtonId, centre: Point, alpha: number): void => {
  const { x, y } = centre;
  const at = (dx: number, dy: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x + dx, y + dy);
  switch (id) {
    case 'ride':
      gfx.fillStyle(RIDE_COLOUR, alpha).fillPoints([at(-12, -18), at(18, 0), at(-12, 18)], true);
      return;
    case 'undo':
      gfx.lineStyle(6, INK, alpha).beginPath();
      gfx.arc(x, y + 3, 14, Math.PI, Math.PI * 2.5).strokePath();
      gfx.fillStyle(INK, alpha).fillPoints([at(-25, 2), at(-3, 2), at(-14, 17)], true);
      return;
    case 'build':
      gfx.lineStyle(7, INK, alpha).lineBetween(x - 14, y + 16, x + 4, y - 2);
      gfx.fillStyle(TRACK_COLOUR, alpha).fillPoints([at(-6, -12), at(4, -22), at(22, -4), at(12, 6)], true);
      return;
    default:
      drawPiece(gfx, id, centre, alpha);
  }
};

export const drawButtons = (gfx: Gfx, buttons: readonly Button[], isDimmed: (id: ButtonId) => boolean): void => {
  for (const { id, x, y, width, height } of buttons) {
    const alpha = isDimmed(id) ? DISABLED_ALPHA : 1;
    gfx.fillStyle(BUTTON_COLOUR, alpha).fillRoundedRect(x, y, width, height, 10);
    gfx.lineStyle(2, INK, alpha).strokeRoundedRect(x, y, width, height, 10);
    drawIcon(gfx, id, { x: x + width / 2, y: y + height / 2 }, alpha);
  }
};

export const drawBar = (gfx: Gfx, screen: { readonly width: number; readonly height: number }): void => {
  gfx.fillStyle(BAR_COLOUR, 1).fillRect(0, screen.height - BAR_HEIGHT, screen.width, BAR_HEIGHT);
};
