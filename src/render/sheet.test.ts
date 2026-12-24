import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { Sheet } from './sheet';

const fakeScene = (): { scene: Phaser.Scene; image: { visible: boolean; crop: unknown[] } } => {
  const image = {
    visible: true,
    crop: [] as unknown[],
    setOrigin: (): object => image,
    setDepth: (): object => image,
    setScale: (): object => image,
    setVisible: (visible: boolean): object => {
      image.visible = visible;
      return image;
    },
    setCrop: (...args: unknown[]): object => {
      image.crop = args;
      return image;
    },
    destroy: vi.fn(),
  };
  const texture = {
    camera: { setOrigin: (): object => texture.camera, setZoom: (): object => texture.camera },
    setSize: vi.fn(),
    clear: (): object => texture,
    draw: (): object => texture,
    render: (): object => texture,
  };
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale: { width: 1688, height: 780, zoom: 0.5 },
    textures: { addDynamicTexture: (): object => texture, remove: vi.fn() },
    add: { image: (): object => image },
  };
  return { scene: scene as unknown as Phaser.Scene, image };
};

describe('Sheet', () => {
  it('crops the image to a dp rectangle in canvas pixels, rounded outwards and kept inside the texture', () => {
    const { scene, image } = fakeScene();
    const sheet = new Sheet(scene, 'hud', 0);
    sheet.bake([], { x: 0, y: 0, width: 844, height: 56.4 });
    expect(image.crop).toEqual([0, 0, 1688, 113]);
    sheet.bake([], { x: -2, y: 10.2, width: 900, height: 20 });
    expect(image.crop).toEqual([0, 20, 1688, 41]);
  });

  it('shows the whole image again when baked without a crop', () => {
    const { scene, image } = fakeScene();
    const sheet = new Sheet(scene, 'hud', 0);
    sheet.bake([], { x: 0, y: 0, width: 100, height: 50 });
    sheet.bake([]);
    expect(image.crop).toEqual([]);
  });

  it('hides the image until it is baked again', () => {
    const { scene, image } = fakeScene();
    const sheet = new Sheet(scene, 'modal', 0.7);
    sheet.hide();
    sheet.bake([]);
    expect(image.visible).toBe(true);
    sheet.hide();
    expect(image.visible).toBe(false);
    sheet.bake([]);
    expect(image.visible).toBe(true);
  });
});
