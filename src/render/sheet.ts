import type * as Phaser from 'phaser';
import { sceneKey } from './canvasTexture';
import { ratioOf } from './utils/density';
import type { Rect } from './utils/layout';

// WebGL tessellates a Graphics again on every frame, so static art is drawn once into a texture and shown as one image
export class Sheet {
  private crop: Rect | undefined;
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
    const allocates = this.baked?.texture.width !== width || this.baked.texture.height !== height;
    const baked = this.baked ?? this.make(width, height);
    this.baked = baked;
    baked.texture.setSize(width, height, false);
    baked.texture.camera.setOrigin(0, 0).setZoom(ratio);
    baked.texture
      .clear()
      .draw([...entries])
      .render();
    // Android WebView 90 (Adreno 330) loses what a 2D canvas paints next, unless a new framebuffer is flushed first
    if (allocates) this.flush();
    baked.image.setScale(1 / ratio).setVisible(true);
    this.crop = crop;
    this.applyCrop(0);
  }

  /** Puts the sheet `x` dp from where it was baked; with a `clip`, only what falls inside it shows. */
  place(x: number, clip?: Rect): void {
    this.baked?.image.setX(x).setVisible(true);
    this.applyCrop(x, clip);
  }

  // the crop lives in the texture, so a sheet moved under a clip shows the part of its crop that is still inside the clip
  private applyCrop(x: number, clip?: Rect): void {
    const { baked, crop } = this;
    if (!baked) return;
    const { width, height } = this.scene.scale;
    const ratio = ratioOf(this.scene.scale);
    if (!crop && !clip) {
      baked.image.setCrop();
      return;
    }
    const whole = crop ?? { x: 0, y: 0, width: width / ratio, height: height / ratio };
    const left = clip ? Math.max(whole.x, clip.x - x) : whole.x;
    const right = clip ? Math.min(whole.x + whole.width, clip.x + clip.width - x) : whole.x + whole.width;
    if (right <= left) {
      baked.image.setVisible(false);
      return;
    }
    const first = Math.max(0, Math.floor(left * ratio));
    const top = Math.max(0, Math.floor(whole.y * ratio));
    const last = Math.min(width, Math.ceil(right * ratio));
    const bottom = Math.min(height, Math.ceil((whole.y + whole.height) * ratio));
    baked.image.setCrop(first, top, last - first, bottom - top);
  }

  private flush(): void {
    const { renderer } = this.scene.game;
    if ('gl' in renderer) renderer.gl.flush();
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
