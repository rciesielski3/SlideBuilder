import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { STRINGS } from './strings';
import { css, FONT_FAMILY, PALETTE } from './theme';
import { ratioOf } from './utils/density';
import { REPLAY_BAR_DP } from './utils/replay';
import type { Insets } from '../platform/safeArea';
import type { Size } from './utils/view';

const DEPTH = 0.4;
const LABEL_DP = 16;
const LABEL_PAD_DP = 4;

interface Parts {
  readonly ratio: number;
  readonly top: Phaser.GameObjects.Image;
  readonly bottom: Phaser.GameObjects.Image;
  readonly label: Phaser.GameObjects.Image;
  text: string;
  at: string;
}

/** The letterbox of the replay: two bars over the world and a baked label; nothing is made after the first show. */
export class ReplayBars {
  private parts: Parts | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  warm(): void {
    this.prepare();
  }

  update(visible: boolean, screen: Size, safe: Insets): void {
    if (!visible) {
      this.hide();
      return;
    }
    const parts = this.prepare();
    const top = REPLAY_BAR_DP + safe.top;
    const bottom = REPLAY_BAR_DP + safe.bottom;
    const at = `${String(screen.width)}|${String(screen.height)}|${String(top)}|${String(bottom)}`;
    if (parts.at !== at) {
      parts.at = at;
      parts.top.setDisplaySize(screen.width, top);
      parts.bottom.setPosition(0, screen.height - bottom).setDisplaySize(screen.width, bottom);
      parts.label.setPosition(screen.width / 2, safe.top + REPLAY_BAR_DP / 2);
    }
    if (parts.text !== STRINGS.replay) this.bakeLabel(parts);
    for (const image of [parts.top, parts.bottom, parts.label]) image.setVisible(true);
  }

  destroy(): void {
    this.release();
    this.parts = undefined;
  }

  private hide(): void {
    const parts = this.parts;
    if (!parts) return;
    for (const image of [parts.top, parts.bottom, parts.label]) image.setVisible(false);
  }

  private release(): void {
    const parts = this.parts;
    if (!parts) return;
    for (const image of [parts.top, parts.bottom, parts.label]) image.destroy();
    if (parts.text !== '') this.scene.textures.remove(this.labelKey(parts.text));
  }

  private key(): string {
    return sceneKey(this.scene, 'replay');
  }

  private bakeLabel(parts: Parts): void {
    const { scene } = this;
    const text = STRINGS.replay;
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) throw new Error('2d canvas is unavailable');
    const font = `bold ${String(LABEL_DP)}px ${FONT_FAMILY}`;
    probe.font = font;
    const width = Math.ceil(probe.measureText(text).width) + LABEL_PAD_DP * 2;
    const height = LABEL_DP + LABEL_PAD_DP * 2;
    // a texture key cannot be repainted in place, so each wording gets its own key and the old one is freed
    const previous = parts.text === '' ? undefined : this.labelKey(parts.text);
    const key = this.labelKey(text);
    if (!scene.textures.exists(key)) {
      addCanvasTexture(
        scene,
        key,
        { width: Math.ceil(width * parts.ratio), height: Math.ceil(height * parts.ratio) },
        { x: parts.ratio, y: parts.ratio },
        (ctx) => {
          ctx.font = font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = css(PALETTE.surface);
          ctx.fillText(text, width / 2, height / 2);
        },
      );
    }
    parts.label.setTexture(key);
    parts.text = text;
    if (previous && previous !== key) scene.textures.remove(previous);
  }

  private labelKey(text: string): string {
    return `${this.key()}:label:${text}`;
  }

  private prepare(): Parts {
    const ratio = ratioOf(this.scene.scale);
    if (this.parts?.ratio === ratio) return this.parts;
    this.release();
    const { add } = this.scene;
    const bar = (): Phaser.GameObjects.Image =>
      add.image(0, 0, '__WHITE').setOrigin(0, 0).setTint(PALETTE.ink).setDepth(DEPTH).setVisible(false);
    this.parts = {
      ratio,
      top: bar(),
      bottom: bar(),
      label: add
        .image(0, 0, '__WHITE')
        .setScale(1 / ratio)
        .setDepth(DEPTH)
        .setVisible(false),
      text: '',
      at: '',
    };
    this.bakeLabel(this.parts);
    return this.parts;
  }
}
