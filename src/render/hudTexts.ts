import type * as Phaser from 'phaser';
import { STRINGS } from './strings';
import { css, PALETTE, TEXT_SIZE, textStyle, UI } from './theme';
import type { ButtonId } from './utils/flow';
import type { Hud } from './utils/hud';
import { outcomeRow, type CardLayout, type ConfirmLayout, type HudLayout } from './utils/layout';
import type { Point } from '../core';

const SPEED_PADDING = 16;
const HINT_STROKE = 4;

export interface HudTexts {
  /** Returns where the outcome icon goes, next to the label just set. */
  readonly update: (
    hud: Hud,
    layout: HudLayout,
    card: CardLayout,
    confirm: ConfirmLayout | undefined,
    pressed?: ButtonId,
  ) => Point;
  readonly setHint: (text: string) => void;
  readonly placeHint: (layout: HudLayout) => void;
}

// call after the card graphics exist: texts draw in creation order, above it
export const createHudTexts = (add: Phaser.GameObjects.GameObjectFactory, resolution = 1): HudTexts => {
  const style = (size: number, colour?: number): ReturnType<typeof textStyle> => textStyle(size, colour, resolution);
  const centred = (size: number): Phaser.GameObjects.Text => add.text(0, 0, '', style(size)).setOrigin(0.5);
  const speed = add.text(0, 0, '', style(TEXT_SIZE.speed)).setOrigin(1, 0.5);
  const count = centred(TEXT_SIZE.body);
  const hint = add
    .text(0, 0, '', { ...style(TEXT_SIZE.label, PALETTE.star), align: 'center' })
    .setStroke(css(PALETTE.surface), HINT_STROKE)
    .setOrigin(0.5);
  const leftAligned = (): Phaser.GameObjects.Text => add.text(0, 0, '', style(TEXT_SIZE.label)).setOrigin(0, 0.5);
  const goals = [leftAligned(), leftAligned(), leftAligned()];
  const checklist = [leftAligned(), leftAligned(), leftAligned()];
  const outcome = centred(TEXT_SIZE.body);
  const score = centred(TEXT_SIZE.speed);
  const banners = [centred(TEXT_SIZE.label), centred(TEXT_SIZE.label)];
  const labels = { levels: centred(TEXT_SIZE.label), build: centred(TEXT_SIZE.label), next: centred(TEXT_SIZE.label) };
  const prompt = centred(TEXT_SIZE.heading);
  const pieces = add.text(0, 0, '', style(TEXT_SIZE.note, PALETTE.muted)).setOrigin(0.5);
  const confirmLabels = { cancel: centred(TEXT_SIZE.label), confirm: centred(TEXT_SIZE.label) };

  return {
    update: (
      { speed: current, count: pieceCount, pieces: pieceTotal, goals: views, result }: Hud,
      layout: HudLayout,
      card: CardLayout,
      confirm: ConfirmLayout | undefined,
      pressed?: ButtonId,
    ): Point => {
      const pushed = (id: ButtonId): number => (id === pressed ? UI.press.shift : 0);
      const { x, y, width, height } = layout.speed;
      speed.setPosition(x + width - SPEED_PADDING, y + height / 2).setText(current);
      count
        .setPosition(layout.count.x + layout.count.width / 2, layout.count.y + layout.count.height / 2)
        .setText(pieceCount);
      goals.forEach((text, i) => {
        const slot = layout.goals[i];
        const view = result ? undefined : views[i];
        text.setPosition(slot?.text.x ?? 0, slot?.text.y ?? 0).setText(view?.short ?? '');
      });
      checklist.forEach((text, i) => {
        const at = card.checklist[i]?.text;
        const sentence = result ? views[i]?.sentence : undefined;
        text.setPosition(at?.x ?? 0, at?.y ?? 0).setText(sentence ?? '');
      });
      outcome.setText(result?.outcomeLabel ?? '');
      const row = outcomeRow(card.outcome, outcome.width);
      outcome.setPosition(row.label.x, row.label.y);
      score.setPosition(card.score.x, card.score.y).setText(result?.score ?? '');
      banners.forEach((text, i) => {
        const rect = card.banners[i];
        const line = rect ? result?.banners[i] : undefined;
        text
          .setPosition((rect?.x ?? 0) + (rect?.width ?? 0) / 2, (rect?.y ?? 0) + (rect?.height ?? 0) / 2)
          .setText(line ?? '');
      });
      for (const id of ['levels', 'build', 'next'] as const) {
        const button = card.buttons.find((b) => b.id === id);
        labels[id]
          .setPosition(
            (button?.x ?? 0) + (button?.width ?? 0) / 2,
            (button?.y ?? 0) + (button?.height ?? 0) / 2 + pushed(id),
          )
          .setText(result && button ? STRINGS[id] : '');
      }
      prompt.setPosition(confirm?.title.x ?? 0, confirm?.title.y ?? 0).setText(confirm ? STRINGS.clearPrompt : '');
      pieces
        .setPosition(confirm?.body.x ?? 0, confirm?.body.y ?? 0)
        .setText(confirm ? STRINGS.clearPieces(pieceTotal) : '');
      for (const id of ['cancel', 'confirm'] as const) {
        const button = confirm?.buttons.find((b) => b.id === id);
        confirmLabels[id]
          .setPosition(
            (button?.x ?? 0) + (button?.width ?? 0) / 2,
            (button?.y ?? 0) + (button?.height ?? 0) / 2 + pushed(id),
          )
          .setText(button ? STRINGS[id] : '');
      }
      return row.icon;
    },
    setHint: (text: string): void => {
      hint.setText(text);
    },
    placeHint: ({ hint: area }: HudLayout): void => {
      hint.setWordWrapWidth(area.width, true).setPosition(area.x + area.width / 2, area.y + area.height / 2);
    },
  };
};
