import * as Phaser from 'phaser';
import {
  boxCorners,
  groundYOf,
  RIDER_PARTS,
  RIDER_SHAPES,
  type Point,
  type RagdollPose,
  type RiderPart,
  type TrackNode,
} from '../core';
import { PALETTE } from './theme';
import { TRACK_WIDTH_PX, trackStroke } from './utils/trackStroke';
import type { ViewTransform } from './utils/view';

const TOWER_WIDTH_M = 0.6;
const RUNG_SPACING_M = 1;

const PART_COLOURS: Readonly<Record<RiderPart, number>> = {
  torso: PALETTE.torso,
  head: PALETTE.head,
  arm: PALETTE.arm,
  leg: PALETTE.legs,
};

export type Gfx = Phaser.GameObjects.Graphics;

export const vectors = (points: readonly Point[]): Phaser.Math.Vector2[] =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y));

const onScreen = (view: ViewTransform, points: readonly Point[]): Phaser.Math.Vector2[] =>
  vectors(points.map(view.toScreen));

export const drawWorld = (gfx: Gfx, view: ViewTransform, nodes: readonly TrackNode[], screenWidth: number): void => {
  const start = nodes[0];
  if (!start) return;
  const groundY = groundYOf(nodes);
  const left = start.x - TOWER_WIDTH_M;
  gfx.lineStyle(4, PALETTE.tower, 1);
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
  gfx.lineStyle(4, PALETTE.ground, 1).lineBetween(0, ground, screenWidth, ground);
  gfx.lineStyle(TRACK_WIDTH_PX, PALETTE.track, 1).strokePoints(onScreen(view, trackStroke(nodes, view.scale)));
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
