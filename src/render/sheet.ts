import type * as Phaser from 'phaser';
import { sceneKey } from './canvasTexture';
import { ratioOf } from './utils/density';
import type { Rect } from './utils/layout';

// WebGL tessellates a Graphics again on every frame, so static art is drawn once into a texture and shown as one image
export class Sheet {
  private baked:
    { readonly texture: Phaser.Textures.DynamicTexture; readonly image: Phaser.GameObjects.Image } | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly name: string,
    private readonly depth: number,
  ) {}

  // the crop, in dp, limits what the GPU composites each frame to the part that holds art
  bake(entries: readonly Phaser.GameObjects.GameObject[], crop?: Rect): void {
    const { width, height } = this.scene.scale;
    const ratio = ratioOf(this.scene.scale);
    const baked = this.baked ?? this.make(width, height);
    this.baked = baked;
    baked.texture.setSize(width, height, false);
    baked.texture.camera.setOrigin(0, 0).setZoom(ratio);
    baked.texture
      .clear()
      .draw([...entries])
      .render();
    baked.image.setScale(1 / ratio).setVisible(true);
    if (!crop) {
      baked.image.setCrop();
      return;
    }
    const left = Math.max(0, Math.floor(crop.x * ratio));
    const top = Math.max(0, Math.floor(crop.y * ratio));
    const right = Math.min(width, Math.ceil((crop.x + crop.width) * ratio));
    const bottom = Math.min(height, Math.ceil((crop.y + crop.height) * ratio));
    baked.image.setCrop(left, top, right - left, bottom - top);
  }

  place(x: number): void {
    this.baked?.image.setX(x).setVisible(true);
  }

  // an empty sheet is still a full-screen blend every frame, so it is hidden instead
  hide(): void {
    this.baked?.image.setVisible(false);
  }

  destroy(): void {
    if (this.baked) this.scene.textures.remove(this.baked.texture);
    this.baked?.image.destroy();
    this.baked = undefined;
  }

  private make(width: number, height: number): NonNullable<Sheet['baked']> {
    const key = sceneKey(this.scene, this.name);
    const texture = this.scene.textures.addDynamicTexture(key, width, height, false);
    if (!texture) throw new Error(`texture ${key} already exists`);
    return { texture, image: this.scene.add.image(0, 0, texture).setOrigin(0, 0).setDepth(this.depth) };
  }
}
