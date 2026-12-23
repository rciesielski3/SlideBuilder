import type * as Phaser from 'phaser';
import { sceneKey } from './canvasTexture';
import { ratioOf } from './utils/density';

// WebGL tessellates a Graphics again on every frame, so static art is drawn once into a texture and shown as one image
export class Sheet {
  private baked:
    { readonly texture: Phaser.Textures.DynamicTexture; readonly image: Phaser.GameObjects.Image } | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly name: string,
    private readonly depth: number,
  ) {}

  bake(entries: readonly Phaser.GameObjects.GameObject[]): void {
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
    baked.image.setScale(1 / ratio);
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
