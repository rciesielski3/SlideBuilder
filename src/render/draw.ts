import * as Phaser from 'phaser';
import type { Point } from '../core';

export type Gfx = Phaser.GameObjects.Graphics;

export const vectors = (points: readonly Point[]): Phaser.Math.Vector2[] =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y));
