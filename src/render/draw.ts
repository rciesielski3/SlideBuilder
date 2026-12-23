import * as Phaser from 'phaser';
import { boxCorners, RIDER_PARTS, RIDER_SHAPES, type Point, type RagdollPose, type RiderPart } from '../core';
import { PALETTE } from './theme';
import type { ViewTransform } from './utils/view';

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
