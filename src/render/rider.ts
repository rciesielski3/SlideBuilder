import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { DEFAULT_LOOK, type Look, type Pose } from '../core';
import { deckHeadTop, headOutline, lookKey, riderArt, type Art, type ArtName } from './riderArt';
import { ratioOf } from './utils/density';
import { textureSize } from './utils/planes';
import {
  DRAW_ORDER,
  farArmMirrored,
  riderRadius,
  STANDING_HEAD_SCALE,
  type Circle,
  type Figure,
  type PartName,
} from './utils/riderPose';
import { MAX_BUILD_SCALE, type ViewTransform } from './utils/view';

// behind the near wall while seated, above it once off the slide; all below the HUD at 0
export const RIDER_DEPTH = { seated: -2.5, ragdoll: -1.5, standing: -1.5 } as const;

// the biggest radius any view asks for, so every texture is only ever scaled down
const BAKE_RADIUS_DP = riderRadius(MAX_BUILD_SCALE);
// the head grows before a landing, so it and its hair are baked that much bigger
const headroomOf = (name: ArtName | 'hair'): number =>
  name === 'head' || name === 'headSurprised' || name === 'hair' ? STANDING_HEAD_SCALE : 1;

interface Images {
  readonly ratio: number;
  readonly parts: Readonly<Record<PartName, Phaser.GameObjects.Image>>;
  readonly standing: Phaser.GameObjects.Image;
  readonly farLeg: Phaser.GameObjects.Image;
  readonly hair: Phaser.GameObjects.Image | undefined;
  readonly keys: readonly string[];
  // setDepth queues a sort of the display list, so it runs only when this changes
  layered?: keyof typeof RIDER_DEPTH;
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

  get deckHeadTop(): number {
    return deckHeadTop(this.look);
  }

  get headOutline(): readonly Circle[] {
    return headOutline(this.look);
  }

  private keyOf(name: ArtName | 'hair'): string {
    return sceneKey(this.scene, `rider:${name}`);
  }

  draw(figure: Figure, view: ViewTransform): void {
    const images = this.prepare();
    const { parts, standing, farLeg, hair, ratio } = images;
    const radius = riderRadius(view.scale);
    const scale = radius / (BAKE_RADIUS_DP * ratio);
    const landing = figure.kind === 'seated' ? figure.landing : undefined;
    standing.setVisible(figure.kind === 'standing');
    for (const name of DRAW_ORDER) parts[name].setVisible(figure.kind !== 'standing');
    farLeg.setVisible(landing !== undefined);
    hair?.setVisible(figure.kind !== 'standing');
    if (figure.kind === 'standing') {
      const at = view.toScreen(figure.at);
      standing.setPosition(at.x, at.y).setScale(scale);
      return;
    }
    parts.head.setTexture(this.keyOf(figure.kind === 'ragdoll' ? 'headSurprised' : 'head'));
    parts.leg.setTexture(this.keyOf(landing ? 'legSingle' : 'leg'));
    const headScale = (scale * (landing?.headScale ?? 1)) / STANDING_HEAD_SCALE;
    const place = (image: Phaser.GameObjects.Image, pose: Pose, size: number): void => {
      const at = view.toScreen(pose);
      image.setPosition(at.x, at.y).setRotation(-pose.angle).setScale(size);
    };
    for (const name of DRAW_ORDER) place(parts[name], figure.parts[name], name === 'head' ? headScale : scale);
    parts.arm2.setFlipX(farArmMirrored(figure.parts));
    if (hair) place(hair, figure.parts.head, headScale);
    if (landing) place(farLeg, landing.farLeg, scale);
    // a rider getting to their feet is off the slide, so its end must not be drawn over them
    const layer = landing ? 'standing' : figure.kind;
    if (images.layered !== layer) {
      for (const image of [hair, farLeg, ...Object.values(parts)]) image?.setDepth(RIDER_DEPTH[layer]);
      images.layered = layer;
    }
  }

  hide(): void {
    for (const image of this.all()) image.setVisible(false);
  }

  destroy(): void {
    const images = this.images;
    if (!images) return;
    for (const image of this.all()) image.destroy();
    for (const key of images.keys) this.scene.textures.remove(key);
    this.images = undefined;
  }

  private all(): Phaser.GameObjects.Image[] {
    if (!this.images) return [];
    const { parts, standing, farLeg, hair } = this.images;
    return [...Object.values(parts), standing, farLeg, ...(hair ? [hair] : [])];
  }

  private prepare(): Images {
    const ratio = ratioOf(this.scene.scale);
    if (this.images?.ratio === ratio) return this.images;
    this.destroy();
    const arts = riderArt(this.look);
    for (const [name, art] of Object.entries(arts) as [ArtName | 'hair', Art][]) {
      const texel = art.unit * BAKE_RADIUS_DP * ratio * headroomOf(name);
      const pixels = textureSize(art, texel);
      addCanvasTexture(this.scene, this.keyOf(name), pixels, { x: texel, y: texel }, (ctx) => {
        ctx.translate(-art.left, -art.top);
        art.paint(ctx);
      });
    }
    const image = (name: ArtName | 'hair', art: Art): Phaser.GameObjects.Image =>
      this.scene.add
        .image(0, 0, this.keyOf(name))
        .setOrigin(-art.left / art.width, (art.pivotY - art.top) / art.height);
    // made first: parts of one depth are drawn in the order they were made, so the loose hair falls behind the body
    const hair = arts.hair && image('hair', arts.hair);
    let farLeg: Phaser.GameObjects.Image | undefined;
    const parts = Object.fromEntries(
      DRAW_ORDER.map((name) => {
        // between the far arm and the near leg, as parts of one depth are drawn in the order they were made
        if (name === 'leg') farLeg = image('legSingle', arts.legSingle);
        return [name, image(name, arts[name])];
      }),
    ) as Record<PartName, Phaser.GameObjects.Image>;
    if (!farLeg) throw new Error('the draw order has no leg');
    this.images = {
      ratio,
      parts,
      standing: image('standing', arts.standing).setDepth(RIDER_DEPTH.standing),
      farLeg,
      hair,
      keys: (Object.keys(arts) as (ArtName | 'hair')[]).map((name) => this.keyOf(name)),
    };
    return this.images;
  }
}
