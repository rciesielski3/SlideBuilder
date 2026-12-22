import { expect, test } from '@playwright/test';
import { MAX_PIECES } from '../src/core/draft';
import { STRINGS } from '../src/render/strings';
import { FONT_FAMILY, TEXT_SIZE } from '../src/render/theme';
import { cardLayout, confirmLayout, hudLayout, outcomeRow, type Rect } from '../src/render/utils/layout';

const screen = { width: 640, height: 360 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SPEED_PADDING = 16;
const BUTTON_ICON_HALF = 22;

test('every label fits its panel on a small landscape screen', async ({ page }) => {
  const widthOf = (text: string, size: number): Promise<number> =>
    page.evaluate(
      ([label, font]) => {
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('no canvas');
        context.font = font;
        return context.measureText(label).width;
      },
      [text, `bold ${String(size)}px ${FONT_FAMILY}`] as const,
    );
  const fits = async (text: string, size: number, centreX: number, panel: Rect): Promise<void> => {
    const half = (await widthOf(text, size)) / 2;
    expect(centreX - half, text).toBeGreaterThanOrEqual(panel.x);
    expect(centreX + half, text).toBeLessThanOrEqual(panel.x + panel.width);
  };

  const hud = hudLayout(screen, noInsets);
  const count = STRINGS.pieceCount(MAX_PIECES, MAX_PIECES);
  await fits(count, TEXT_SIZE.body, hud.count.x + hud.count.width / 2, hud.count);
  const speed = await widthOf(`199 ${STRINGS.speedUnit}`, TEXT_SIZE.speed);
  expect(speed).toBeLessThanOrEqual(hud.speed.width - SPEED_PADDING);

  const { card, buttons, labels, icons, outcome, caption, score, topSpeed } = cardLayout(screen, noInsets);
  await fits(STRINGS.score, TEXT_SIZE.label, caption.x, card);
  await fits('9999', TEXT_SIZE.score, score.x, card);
  await fits(`${STRINGS.topSpeed} 199 ${STRINGS.speedUnit}`, TEXT_SIZE.body, topSpeed.x, card);
  for (const label of Object.values(STRINGS.outcome)) {
    const width = await widthOf(label, TEXT_SIZE.body);
    const row = outcomeRow(outcome, width);
    expect(row.icon.x - 20, label).toBeGreaterThanOrEqual(card.x);
    expect(row.label.x + width / 2, label).toBeLessThanOrEqual(card.x + card.width);
  }
  for (const button of buttons) {
    if (button.id !== 'build' && button.id !== 'replay') throw new Error(`unexpected ${button.id}`);
    const left = icons[button.id].x + BUTTON_ICON_HALF;
    const area = { ...button, x: left, width: button.x + button.width - left };
    await fits(STRINGS[button.id], TEXT_SIZE.label, labels[button.id].x, area);
  }

  const confirm = confirmLayout(screen, noInsets);
  await fits(STRINGS.clearPrompt, TEXT_SIZE.body, confirm.prompt.x, confirm.card);
  for (const button of confirm.buttons) {
    if (button.id !== 'cancel' && button.id !== 'confirm') throw new Error(`unexpected ${button.id}`);
    const left = confirm.icons[button.id].x + BUTTON_ICON_HALF;
    const area = { ...button, x: left, width: button.x + button.width - left };
    await fits(STRINGS[button.id], TEXT_SIZE.label, confirm.labels[button.id].x, area);
  }
});
