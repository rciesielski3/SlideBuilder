import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { DEFAULT_TRACK, drawButtons } from './drawHud';
import { paintPicture } from './paintLook';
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
const DEPTH = { sheet: 1.2, picture: 1.3, text: 1.4 } as const;
const DISC_LINE = 3;

/** The "New reward!" window: its own sheet, picture and texts, and the picture's texture lives only while it is open. */
export class RewardDialog {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly sheet: Sheet;
  private readonly texts: {
    readonly title: Phaser.GameObjects.Text;
    readonly name: Phaser.GameObjects.Text;
    readonly later: Phaser.GameObjects.Text;
    readonly wear: Phaser.GameObjects.Text;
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
    this.sheet = new Sheet(scene, 'reward', DEPTH.sheet);
    this.texts = {
      title: text(TEXT_SIZE.heading),
      name: text(TEXT_SIZE.label, PALETTE.muted),
      later: text(TEXT_SIZE.label),
      wear: text(TEXT_SIZE.label, PALETTE.goIcon),
    };
  }

  /** Draws the window, or closes it and frees the picture when there is none. */
  update(view: RewardView | undefined, screen: Size, pressed: ButtonId | undefined): void {
    if (!view) {
      this.close();
      return;
    }
    const { layout } = view;
    const { disc } = layout;
    const { gfx } = this;
    gfx.clear();
    drawDialog(gfx, screen, layout.card);
    gfx.fillStyle(PALETTE.goalEarned, 1).fillCircle(disc.x, disc.y, disc.radius);
    gfx.lineStyle(DISC_LINE, PALETTE.ink, 1).strokeCircle(disc.x, disc.y, disc.radius);
    drawButtons(gfx, layout.buttons, { isDimmed: () => false, pressed, track: DEFAULT_TRACK, main: 'wear' });
    this.sheet.bake([gfx]);
    this.place(view);
    const { title, name, later, wear } = this.texts;
    const label = (id: 'later' | 'wear', text: Phaser.GameObjects.Text, words: string): void => {
      const button = layout.buttons.find((b) => b.id === id);
      const shift = id === pressed ? UI.press.shift : 0;
      text
        .setPosition((button?.x ?? 0) + (button?.width ?? 0) / 2, (button?.y ?? 0) + (button?.height ?? 0) / 2 + shift)
        .setText(words)
        .setVisible(true);
    };
    title.setPosition(layout.title.x, layout.title.y).setText(view.title).setVisible(true);
    name.setPosition(layout.name.x, layout.name.y).setText(view.name).setVisible(true);
    label('later', later, view.later);
    label('wear', wear, view.wear);
  }

  destroy(): void {
    this.close();
    this.gfx.destroy();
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

  private place({ picture }: RewardView): void {
    const ratio = ratioOf(this.scene.scale);
    const { rect, kind, look } = picture;
    const key = sceneKey(
      this.scene,
      `reward:${kind}:${lookKey(look)}:${String(rect.width)}x${String(rect.height)}@${String(ratio)}`,
    );
    if (this.picture?.key !== key) {
      this.free();
      addCanvasTexture(this.scene, key, textureSize(rect, ratio), { x: ratio, y: ratio }, paintPicture(picture, rect));
      this.picture = { key, image: this.scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH.picture) };
    }
    this.picture.image.setPosition(rect.x, rect.y).setDisplaySize(rect.width, rect.height);
  }
}
