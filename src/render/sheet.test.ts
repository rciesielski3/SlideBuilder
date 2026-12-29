import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { Sheet } from './sheet';

const fakeScene = (
  webgl = true,
): {
  scene: Phaser.Scene;
  image: { visible: boolean; crop: unknown[] };
  calls: string[];
  resize: (width: number, height: number) => void;
} => {
  const calls: string[] = [];
  const image = {
    visible: true,
    crop: [] as unknown[],
    setOrigin: (): object => image,
    setDepth: (): object => image,
    setScale: (): object => image,
    setX: (): object => image,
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
    width: 1688,
    height: 780,
    camera: { setOrigin: (): object => texture.camera, setZoom: (): object => texture.camera },
    setSize: (width: number, height: number): void => {
      Object.assign(texture, { width, height });
    },
    clear: (): object => texture,
    draw: (): object => texture,
    render: (): object => {
      calls.push('render');
      return texture;
    },
  };
  const scale = { width: 1688, height: 780, zoom: 0.5 };
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale,
    game: { renderer: webgl ? { gl: { flush: (): unknown => calls.push('flush') } } : {} },
    textures: { addDynamicTexture: (): object => texture, remove: vi.fn() },
    add: { image: (): object => image },
  };
  const resize = (width: number, height: number): void => {
    Object.assign(scale, { width, height });
  };
  return { scene: scene as unknown as Phaser.Scene, image, calls, resize };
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

  describe('flushing WebGL', () => {
    it('flushes after the render that fills a new texture, and not when the same one is baked again', () => {
      const { scene, calls } = fakeScene();
      const sheet = new Sheet(scene, 'reward', 1);
      sheet.bake([]);
      expect(calls).toEqual(['render', 'flush']);
      sheet.bake([]);
      expect(calls).toEqual(['render', 'flush', 'render']);
    });

    it.each([
      ['width', 1600, 780],
      ['height', 1688, 720],
    ])('flushes again when a new screen %s makes the texture allocate anew', (_side, width, height) => {
      const { scene, calls, resize } = fakeScene();
      const sheet = new Sheet(scene, 'hud', 0);
      sheet.bake([]);
      calls.length = 0;
      resize(width, height);
      sheet.bake([]);
      expect(calls).toEqual(['render', 'flush']);
    });

    it('has nothing to flush without WebGL', () => {
      const { scene, calls } = fakeScene(false);
      new Sheet(scene, 'hud', 0).bake([]);
      expect(calls).toEqual(['render']);
    });
  });

  describe('placed under a clip', () => {
    const clip = { x: 100, y: 0, width: 300, height: 400 };
    const baked = (): ReturnType<typeof fakeScene> & { sheet: Sheet } => {
      const made = fakeScene();
      const sheet = new Sheet(made.scene, 'page', 0.5);
      sheet.bake([], { x: 100, y: 20, width: 300, height: 100 });
      return { ...made, sheet };
    };

    it('shows all of its crop while it stands inside the clip', () => {
      const { sheet, image } = baked();
      sheet.place(0, clip);
      expect(image.crop).toEqual([200, 40, 600, 200]);
    });

    it('shows the part of its crop that is still inside when it is moved aside, in the texture of the sheet', () => {
      const { sheet, image } = baked();
      sheet.place(-60, clip);
      expect(image.crop).toEqual([320, 40, 480, 200]);
      sheet.place(60, clip);
      expect(image.crop).toEqual([200, 40, 480, 200]);
    });

    it('hides when nothing of it is inside, and shows again when it comes back', () => {
      const { sheet, image } = baked();
      sheet.place(300, clip);
      expect(image.visible).toBe(false);
      sheet.place(-300, clip);
      expect(image.visible).toBe(false);
      sheet.place(0, clip);
      expect(image.visible).toBe(true);
    });

    it('keeps its own crop when placed without a clip', () => {
      const { sheet, image } = baked();
      sheet.place(-60, clip);
      sheet.place(-60);
      expect(image.crop).toEqual([200, 40, 600, 200]);
    });
  });
});
