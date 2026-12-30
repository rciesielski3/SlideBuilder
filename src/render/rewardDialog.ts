import type * as Phaser from 'phaser';
import { themeOf } from '../content/themes';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { DEFAULT_TRACK, drawButtons } from './drawHud';
import { drawPreviewFrame } from './drawMenu';
import { paintPicture } from './paintLook';
import { paintPreview } from './paintPreview';
import { lookKey } from './riderArt';
import { Sheet } from './sheet';
import { PALETTE, TEXT_SIZE, textStyle, UI } from './theme';
import { drawDialog } from './ui/dialog';
import { ratioOf } from './utils/density';
import type { ButtonId } from './utils/flow';
import { textureSize } from './utils/planes';
import type { RewardView } from './utils/rewardView';
import type { Size } from './utils/view';

// above the result window and its texts (modal sheet 0.7, texts 1), below the hint
const DEPTH = { sheet: 1.2, text: 1.4 } as const;
const DISC_LINE = 3;

/** The "New reward!" and "New world!" windows: their own sheet and texts, and a picture whose texture lives only while it is shown. */
export class RewardDialog {
  private readonly gfx: Phaser.GameObjects.Graphics;
  // lies over the picture
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly sheet: Sheet;
  private readonly texts: {
    readonly title: Phaser.GameObjects.Text;
    readonly name: Phaser.GameObjects.Text;
    readonly later: Phaser.GameObjects.Text;
    readonly action: Phaser.GameObjects.Text;
  };
  private picture: { readonly key: string; readonly image: Phaser.GameObjects.Image } | undefined;

  constructor(private readonly scene: Phaser.Scene) {
    const resolution = ratioOf(scene.scale);
    const text = (size: number, colour: number = PALETTE.ink): Phaser.GameObjects.Text =>
      scene.add
        .text(0, 0, '', textStyle(size, colour, resolution))
        .setOrigin(0.5)
        .setDepth(DEPTH.text)
        .setVisible(false);
    this.gfx = scene.make.graphics({}, false);
    this.frame = scene.make.graphics({}, false);
    this.sheet = new Sheet(scene, 'reward', DEPTH.sheet);
    this.texts = {
      title: text(TEXT_SIZE.heading),
      name: text(TEXT_SIZE.label, PALETTE.muted),
      later: text(TEXT_SIZE.label),
      action: text(TEXT_SIZE.label, PALETTE.goIcon),
    };
  }

  /** Draws the window, or closes it and frees the picture when there is none. */
  update(view: RewardView | undefined, screen: Size, pressed: ButtonId | undefined): void {
    if (!view) {
      this.close();
      return;
    }
    const { layout, picture } = view;
    const { gfx, frame } = this;
    const [later, main] = layout.buttons;
    gfx.clear();
    frame.clear();
    drawDialog(gfx, screen, layout.card);
    if ('theme' in picture) {
      drawPreviewFrame(frame, picture.rect);
    } else {
      const { x, y, radius } = layout.disc;
      gfx.fillStyle(PALETTE.goalEarned, 1).fillCircle(x, y, radius);
      gfx.lineStyle(DISC_LINE, PALETTE.ink, 1).strokeCircle(x, y, radius);
    }
    drawButtons(gfx, layout.buttons, { isDimmed: () => false, pressed, track: DEFAULT_TRACK, main: main?.id });
    this.sheet.bake([gfx, this.place(picture), frame]);
    const { texts } = this;
    const write = (text: Phaser.GameObjects.Text, { x, y }: { x: number; y: number }, words: string): void => {
      text.setPosition(x, y).setText(words).setVisible(true);
    };
    write(texts.title, layout.title, view.title);
    write(texts.name, layout.name, view.name);
    for (const [button, text, words] of [
      [later, texts.later, view.later],
      [main, texts.action, view.action],
    ] as const) {
      if (!button) continue;
      const shift = button.id === pressed ? UI.press.shift : 0;
      write(text, { x: button.x + button.width / 2, y: button.y + button.height / 2 + shift }, words);
    }
  }

  destroy(): void {
    this.close();
    this.gfx.destroy();
    this.frame.destroy();
    this.sheet.destroy();
    for (const text of Object.values(this.texts)) text.destroy();
  }

  private close(): void {
    this.sheet.hide();
    for (const text of Object.values(this.texts)) text.setVisible(false);
    this.free();
  }

  private free(): void {
    if (!this.picture) return;
    this.picture.image.destroy();
    this.scene.textures.remove(this.picture.key);
    this.picture = undefined;
  }

  // the image is only ever baked into the sheet, so it stays off the display list
  private place(picture: RewardView['picture']): Phaser.GameObjects.Image {
    const ratio = ratioOf(this.scene.scale);
    const { rect } = picture;
    const art = 'theme' in picture ? `world:${picture.theme}` : `${picture.kind}:${lookKey(picture.look)}`;
    const key = sceneKey(this.scene, `reward:${art}:${String(rect.width)}x${String(rect.height)}@${String(ratio)}`);
    if (this.picture?.key !== key) {
      this.free();
      const paint =
        'theme' in picture ? paintPreview(themeOf(picture.theme), rect, picture) : paintPicture(picture, rect);
      addCanvasTexture(this.scene, key, textureSize(rect, ratio), { x: ratio, y: ratio }, paint);
      this.picture = { key, image: this.scene.make.image({ key }, false).setOrigin(0, 0) };
    }
    return this.picture.image.setPosition(rect.x, rect.y).setDisplaySize(rect.width, rect.height);
  }
}
