import type * as Phaser from 'phaser';
import type { Paint } from './paintBackdrop';
import type { Size } from './utils/view';

/** Paints once into a canvas texture; the outer rows are cleared so scaled edges never bleed. */
export const addCanvasTexture = (
  scene: Phaser.Scene,
  key: string,
  pixels: Size,
  scale: { x: number; y: number },
  paint: Paint,
): void => {
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas is unavailable');
  ctx.scale(scale.x, scale.y);
  paint(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pixels.width, 1);
  ctx.clearRect(0, pixels.height - 1, pixels.width, 1);
  scene.textures.addCanvas(key, canvas);
};

// texture keys are global to the game, so each scene's keys carry its own key and one scene never frees another's
export const sceneKey = (scene: Phaser.Scene, name: string): string => `${scene.sys.settings.key}:${name}`;
