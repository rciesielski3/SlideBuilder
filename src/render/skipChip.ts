import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { css, PALETTE } from './theme';
import { ratioOf } from './utils/density';
import type { Rect } from './utils/layout';

const DEPTH = 0.5;
const LINE = 3;
const ARROW = { height: 0.66, width: 0.17, gap: 0.04 } as const;

const paintChip =
  ({ width, height }: Rect) =>
  (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    ctx.roundRect(LINE / 2, LINE / 2, width - LINE, height - LINE, height / 2);
    ctx.fillStyle = css(PALETTE.surface);
    ctx.fill();
    ctx.lineWidth = LINE;
    ctx.strokeStyle = css(PALETTE.ink);
    ctx.stroke();
    // fast-forward: two triangles side by side, centred on the chip
    const arrowW = width * ARROW.width;
    const arrowH = height * ARROW.height;
    const left = (width - 2 * arrowW - width * ARROW.gap) / 2;
    ctx.fillStyle = css(PALETTE.ink);
    for (const x of [left, left + arrowW + width * ARROW.gap]) {
      ctx.beginPath();
      ctx.moveTo(x, (height - arrowH) / 2);
      ctx.lineTo(x + arrowW, height / 2);
      ctx.lineTo(x, (height + arrowH) / 2);
      ctx.closePath();
      ctx.fill();
    }
  };

interface Parts {
  readonly ratio: number;
  readonly image: Phaser.GameObjects.Image;
}

/** The skip chip of the ride: painted once and shown, with nothing to redraw; a tap anywhere does the skipping. */
export class SkipChip {
  private parts: Parts | undefined;
  private at: { readonly x: number; readonly y: number } | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  update(visible: boolean, area: Rect): void {
    if (!visible) {
      this.parts?.image.setVisible(false);
      return;
    }
    const { image } = this.prepare(area);
    if (this.at?.x !== area.x || this.at.y !== area.y) {
      this.at = { x: area.x, y: area.y };
      image.setPosition(area.x, area.y);
    }
    image.setVisible(true);
  }

  destroy(): void {
    this.release();
    this.parts = undefined;
    this.at = undefined;
  }

  private release(): void {
    if (!this.parts) return;
    this.parts.image.destroy();
    this.scene.textures.remove(this.key());
  }

  private key(): string {
    return sceneKey(this.scene, 'skip');
  }

  private prepare(area: Rect): Parts {
    const ratio = ratioOf(this.scene.scale);
    if (this.parts?.ratio === ratio) return this.parts;
    this.release();
    this.at = undefined;
    const pixels = { width: Math.ceil(area.width * ratio), height: Math.ceil(area.height * ratio) };
    addCanvasTexture(this.scene, this.key(), pixels, { x: ratio, y: ratio }, paintChip(area));
    this.parts = {
      ratio,
      image: this.scene.add
        .image(0, 0, this.key())
        .setOrigin(0, 0)
        .setScale(1 / ratio)
        .setDepth(DEPTH)
        .setVisible(false),
    };
    return this.parts;
  }
}
