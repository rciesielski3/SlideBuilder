import type * as Phaser from 'phaser';
import type { Point } from '../core';
import { STRINGS } from './strings';
import { css, PALETTE, TEXT_SIZE, textStyle, UI } from './theme';
import type { ButtonId } from './utils/flow';
import type { Hud } from './utils/hud';
import { iconLabel, type CardLayout, type ConfirmLayout, type GoalPill, type HudLayout } from './utils/layout';

const SPEED_PADDING = 16;
const HINT_STROKE = 4;
const RESULT_IDS = ['levels', 'build', 'next'] as const;

// the bar texts sit above the bar art, the window texts above the window; the hint above everything
export const TEXT_DEPTH = { hud: 0.5, modal: 1, hint: 2 } as const;

export interface HudTexts {
  /** Returns where the icons of the result buttons go beside their labels, null where only the label fits. */
  readonly update: (
    hud: Hud,
    layout: HudLayout,
    pills: readonly GoalPill[],
    card: CardLayout,
    confirm: ConfirmLayout | undefined,
    pressed?: ButtonId,
  ) => Partial<Record<ButtonId, Point | null>>;
  /** The only text that changes every frame of a ride. */
  readonly setSpeed: (text: string) => void;
  readonly setHint: (text: string) => void;
  readonly placeHint: (layout: HudLayout) => void;
}

export const createHudTexts = (add: Phaser.GameObjects.GameObjectFactory, resolution = 1): HudTexts => {
  const style = (size: number, colour?: number): ReturnType<typeof textStyle> => textStyle(size, colour, resolution);
  const make = (size: number, depth: number, originX = 0.5, colour?: number): Phaser.GameObjects.Text =>
    add.text(0, 0, '', style(size, colour)).setOrigin(originX, 0.5).setDepth(depth);
  const speed = make(TEXT_SIZE.speed, TEXT_DEPTH.hud, 1);
  const count = make(TEXT_SIZE.label, TEXT_DEPTH.hud);
  const chips = [0, 1, 2].map(() => make(TEXT_SIZE.note, TEXT_DEPTH.hud, 0));
  const hint = add
    .text(0, 0, '', { ...style(TEXT_SIZE.label, PALETTE.star), align: 'center' })
    .setStroke(css(PALETTE.surface), HINT_STROKE)
    .setOrigin(0.5)
    .setDepth(TEXT_DEPTH.hint);
  const title = make(TEXT_SIZE.heading, TEXT_DEPTH.modal);
  const score = make(TEXT_SIZE.score, TEXT_DEPTH.modal);
  const rows = [0, 1, 2].map(() => make(TEXT_SIZE.note, TEXT_DEPTH.modal, 0));
  const banners = [0, 1].map(() => make(TEXT_SIZE.label, TEXT_DEPTH.modal));
  const labels = Object.fromEntries(RESULT_IDS.map((id) => [id, make(TEXT_SIZE.label, TEXT_DEPTH.modal)])) as Record<
    (typeof RESULT_IDS)[number],
    Phaser.GameObjects.Text
  >;
  const prompt = make(TEXT_SIZE.heading, TEXT_DEPTH.modal);
  const pieces = make(TEXT_SIZE.note, TEXT_DEPTH.modal, 0.5, PALETTE.muted);
  const confirmLabels = {
    cancel: make(TEXT_SIZE.label, TEXT_DEPTH.modal),
    confirm: make(TEXT_SIZE.label, TEXT_DEPTH.modal),
  };

  return {
    update: (hud, layout, pills, card, confirm, pressed): Partial<Record<ButtonId, Point | null>> => {
      const { result } = hud;
      const pushed = (id: ButtonId): number => (id === pressed ? UI.press.shift : 0);
      const { x, y, width, height } = layout.speed;
      speed.setPosition(x + width - SPEED_PADDING, y + height / 2).setText(hud.speed);
      count.setPosition(layout.countText.x, layout.countText.y).setText(hud.count);
      chips.forEach((text, i) => {
        const pill = pills[i];
        const view = result ? undefined : hud.goals[i];
        text.setPosition(pill?.text.x ?? 0, pill?.text.y ?? 0).setText(view?.chip ?? '');
      });

      title.setPosition(card.title.x, card.title.y).setText(result?.outcomeLabel ?? '');
      score
        .setFontSize(card.scoreSize)
        .setPosition(card.score.x, card.score.y)
        .setText(result?.score ?? '');
      rows.forEach((text, i) => {
        const row = card.rows[i];
        const view = result?.rows[i];
        const at = view?.bar ? row?.barText : row?.text;
        text
          .setWordWrapWidth((view?.bar ? row?.barWrap : row?.wrap) ?? 0, true)
          .setPosition(at?.x ?? 0, at?.y ?? 0)
          .setText(view?.label ?? '');
      });
      banners.forEach((text, i) => {
        const rect = card.banners[i];
        const line = rect ? result?.banners[i] : undefined;
        text
          .setPosition((rect?.x ?? 0) + (rect?.width ?? 0) / 2, (rect?.y ?? 0) + (rect?.height ?? 0) / 2)
          .setText(line ?? '');
      });
      const icons: Partial<Record<ButtonId, Point | null>> = {};
      for (const id of RESULT_IDS) {
        const button = card.buttons.find((b) => b.id === id);
        const label = labels[id].setText(result && button ? STRINGS[id] : '');
        if (!button) continue;
        label.setColor(css(id === card.main ? PALETTE.goIcon : PALETTE.ink));
        const placed = iconLabel({ ...button, y: button.y + button.height / 2 }, label.width);
        label.setPosition(placed.label.x, placed.label.y + pushed(id));
        icons[id] = placed.icon ?? null;
      }

      prompt.setPosition(confirm?.title.x ?? 0, confirm?.title.y ?? 0).setText(confirm ? STRINGS.clearPrompt : '');
      pieces
        .setPosition(confirm?.body.x ?? 0, confirm?.body.y ?? 0)
        .setText(confirm ? STRINGS.clearPieces(hud.pieces) : '');
      for (const id of ['cancel', 'confirm'] as const) {
        const button = confirm?.buttons.find((b) => b.id === id);
        confirmLabels[id]
          .setPosition(
            (button?.x ?? 0) + (button?.width ?? 0) / 2,
            (button?.y ?? 0) + (button?.height ?? 0) / 2 + pushed(id),
          )
          .setText(button ? STRINGS[id] : '');
      }
      return icons;
    },
    setSpeed: (text: string): void => {
      speed.setText(text);
    },
    setHint: (text: string): void => {
      hint.setText(text);
    },
    placeHint: ({ hint: area }: HudLayout): void => {
      hint.setWordWrapWidth(area.width, true).setPosition(area.x + area.width / 2, area.y + area.height / 2);
    },
  };
};
