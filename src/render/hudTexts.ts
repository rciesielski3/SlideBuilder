import type * as Phaser from 'phaser';
import { STRINGS } from './strings';
import { css, PALETTE, TEXT_SIZE, textStyle } from './theme';
import type { Hud } from './utils/hud';
import { outcomeRow, type CardLayout, type ConfirmLayout, type HudLayout } from './utils/layout';
import type { Point } from '../core';

const SPEED_PADDING = 16;
const HINT_STROKE = 4;

export interface HudTexts {
  /** Returns where the outcome icon goes, next to the label just set. */
  readonly update: (hud: Hud, layout: HudLayout, card: CardLayout, confirm: ConfirmLayout | undefined) => Point;
  readonly setHint: (text: string) => void;
  readonly placeHint: (layout: HudLayout) => void;
}

// call after the card graphics exist: texts draw in creation order, above it
export const createHudTexts = (add: Phaser.GameObjects.GameObjectFactory): HudTexts => {
  const centred = (size: number): Phaser.GameObjects.Text => add.text(0, 0, '', textStyle(size)).setOrigin(0.5);
  const speed = add.text(0, 0, '', textStyle(TEXT_SIZE.speed)).setOrigin(1, 0.5);
  const count = centred(TEXT_SIZE.body);
  const hint = add
    .text(0, 0, '', { ...textStyle(TEXT_SIZE.label, PALETTE.star), align: 'center' })
    .setStroke(css(PALETTE.surface), HINT_STROKE)
    .setOrigin(0.5);
  const outcome = centred(TEXT_SIZE.body);
  const caption = centred(TEXT_SIZE.label);
  const score = centred(TEXT_SIZE.score);
  const topSpeed = centred(TEXT_SIZE.body);
  const labels = { build: centred(TEXT_SIZE.label), replay: centred(TEXT_SIZE.label) };
  const prompt = centred(TEXT_SIZE.body);
  const confirmLabels = { cancel: centred(TEXT_SIZE.label), confirm: centred(TEXT_SIZE.label) };

  return {
    update: (
      { speed: current, count: pieces, result }: Hud,
      layout: HudLayout,
      card: CardLayout,
      confirm: ConfirmLayout | undefined,
    ): Point => {
      const { x, y, width, height } = layout.speed;
      speed.setPosition(x + width - SPEED_PADDING, y + height / 2).setText(current);
      count
        .setPosition(layout.count.x + layout.count.width / 2, layout.count.y + layout.count.height / 2)
        .setText(pieces);
      outcome.setText(result?.outcomeLabel ?? '');
      const row = outcomeRow(card.outcome, outcome.width);
      outcome.setPosition(row.label.x, row.label.y);
      caption.setPosition(card.caption.x, card.caption.y).setText(result ? STRINGS.score : '');
      score.setPosition(card.score.x, card.score.y).setText(result?.score ?? '');
      topSpeed.setPosition(card.topSpeed.x, card.topSpeed.y).setText(result?.topSpeed ?? '');
      for (const id of ['build', 'replay'] as const) {
        const { x: labelX, y: labelY } = card.labels[id];
        labels[id].setPosition(labelX, labelY).setText(result ? STRINGS[id] : '');
      }
      prompt.setPosition(confirm?.prompt.x ?? 0, confirm?.prompt.y ?? 0).setText(confirm ? STRINGS.clearPrompt : '');
      for (const id of ['cancel', 'confirm'] as const) {
        const at = confirm?.labels[id];
        confirmLabels[id].setPosition(at?.x ?? 0, at?.y ?? 0).setText(confirm ? STRINGS[id] : '');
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
