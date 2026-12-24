import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { DEFAULT_LOOK, type Look } from '../core';
import { lookKey, riderArt, type ArtName } from './riderArt';
import { ratioOf } from './utils/density';
import { textureSize } from './utils/planes';
import { DRAW_ORDER, riderRadius, type Figure, type PartName } from './utils/riderPose';
import { MAX_BUILD_SCALE, type ViewTransform } from './utils/view';

// behind the near wall while seated, above it once off the slide; all below the HUD at 0
export const RIDER_DEPTH = { seated: -2.5, ragdoll: -1.5, standing: -1.5 } as const;

// the biggest radius any view asks for, so every texture is only ever scaled down
const BAKE_RADIUS_DP = riderRadius(MAX_BUILD_SCALE);

interface Images {
  readonly ratio: number;
  readonly look: string;
  readonly parts: Readonly<Record<PartName, Phaser.GameObjects.Image>>;
  readonly standing: Phaser.GameObjects.Image;
  // setDepth queues a sort of the display list, so it runs only when this changes
  layered?: 'seated' | 'ragdoll';
}

export class Rider {
  private images: Images | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private look: Look = DEFAULT_LOOK,
  ) {}

  /** The pictures are made again at the next draw, so call this between rides and not during one. */
  setLook(look: Look): void {
    if (lookKey(look) === lookKey(this.look)) return;
    this.look = look;
    this.destroy();
  }

  private keyOf(name: ArtName): string {
    return sceneKey(this.scene, `rider:${name}`);
  }

  draw(figure: Figure, view: ViewTransform): void {
    const images = this.prepare();
    const { parts, standing, ratio } = images;
    const radius = riderRadius(view.scale);
    const scale = radius / (BAKE_RADIUS_DP * ratio);
    standing.setVisible(figure.kind === 'standing');
    for (const name of DRAW_ORDER) parts[name].setVisible(figure.kind !== 'standing');
    if (figure.kind === 'standing') {
      const at = view.toScreen(figure.at);
      standing.setPosition(at.x, at.y).setScale(scale);
      return;
    }
    parts.head.setTexture(this.keyOf(figure.kind === 'ragdoll' ? 'headSurprised' : 'head'));
    for (const name of DRAW_ORDER) {
      const pose = figure.parts[name];
      const at = view.toScreen(pose);
      parts[name].setPosition(at.x, at.y).setRotation(-pose.angle).setScale(scale);
    }
    if (images.layered !== figure.kind) {
      for (const name of DRAW_ORDER) parts[name].setDepth(RIDER_DEPTH[figure.kind]);
      images.layered = figure.kind;
    }
  }

  hide(): void {
    if (!this.images) return;
    for (const image of [...Object.values(this.images.parts), this.images.standing]) image.setVisible(false);
  }

  destroy(): void {
    const images = this.images;
    if (!images) return;
    for (const image of [...Object.values(images.parts), images.standing]) image.destroy();
    for (const name of Object.keys(riderArt(this.look)) as ArtName[]) this.scene.textures.remove(this.keyOf(name));
    this.images = undefined;
  }

  private prepare(): Images {
    const ratio = ratioOf(this.scene.scale);
    if (this.images?.ratio === ratio) return this.images;
    this.destroy();
    const arts = riderArt(this.look);
    for (const name of Object.keys(arts) as ArtName[]) {
      const art = arts[name];
      const texel = art.unit * BAKE_RADIUS_DP * ratio;
      const pixels = textureSize(art, texel);
      addCanvasTexture(this.scene, this.keyOf(name), pixels, { x: texel, y: texel }, (ctx) => {
        ctx.translate(-art.left, -art.top);
        art.paint(ctx);
      });
    }
    const image = (name: ArtName): Phaser.GameObjects.Image => {
      const art = arts[name];
      return this.scene.add
        .image(0, 0, this.keyOf(name))
        .setOrigin(-art.left / art.width, (art.pivotY - art.top) / art.height);
    };
    const parts = Object.fromEntries(DRAW_ORDER.map((name) => [name, image(name)])) as Record<
      PartName,
      Phaser.GameObjects.Image
    >;
    this.images = {
      ratio,
      look: lookKey(this.look),
      parts,
      standing: image('standing').setDepth(RIDER_DEPTH.standing),
    };
    return this.images;
  }
}
