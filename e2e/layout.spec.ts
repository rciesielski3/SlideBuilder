import { expect, test } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import { MAX_PIECES } from '../src/core/draft';
import { parseWorld } from '../src/core/levels';
import { STRINGS } from '../src/render/strings';
import { FONT_FAMILY, TEXT_SIZE } from '../src/render/theme';
import { cardLayout, confirmLayout, hudLayout, outcomeRow, type Rect } from '../src/render/utils/layout';

const screen = { width: 640, height: 360 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SPEED_PADDING = 16;
const BUTTON_ICON_HALF = 22;
const CHECK_RIGHT_PADDING = 16;
const GOAL_RIGHT_PADDING = 4;
const BUTTON_LABEL_MARGIN = 8;
const variants = [
  { name: '640x360', size: screen, insets: noInsets },
  { name: '640x360 notched', size: screen, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
  {
    name: '568x320 side notches',
    size: { width: 568, height: 320 },
    insets: { top: 0, right: 59, bottom: 21, left: 59 },
  },
];
const goals = parseWorld(w1Json).levels.flatMap((level) => level.stars);
const IDS = ['levels', 'build', 'next'] as const;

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

  const { card, buttons, outcome, score } = cardLayout(screen, noInsets);
  await fits('9999', TEXT_SIZE.speed, score.x, card);
  for (const label of Object.values(STRINGS.outcome)) {
    const width = await widthOf(label, TEXT_SIZE.body);
    const row = outcomeRow(outcome, width);
    expect(row.icon.x - 20, label).toBeGreaterThanOrEqual(card.x);
    expect(row.label.x + width / 2, label).toBeLessThanOrEqual(card.x + card.width);
  }
  for (const button of buttons) {
    const id = IDS.find((candidate) => candidate === button.id);
    if (!id) throw new Error(`unexpected ${button.id}`);
    const margin = BUTTON_LABEL_MARGIN;
    await fits(STRINGS[id], TEXT_SIZE.label, button.x + button.width / 2, {
      ...button,
      x: button.x + margin,
      width: button.width - 2 * margin,
    });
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

test.describe('goal wording', () => {
  for (const { name, size, insets } of variants) {
    test(`fits the top bar goals and the result checklist on ${name}`, async ({ page }) => {
      const widthOf = (text: string, fontSize: number): Promise<number> =>
        page.evaluate(
          ([label, font]) => {
            const context = document.createElement('canvas').getContext('2d');
            if (!context) throw new Error('no canvas');
            context.font = font;
            return context.measureText(label).width;
          },
          [text, `bold ${String(fontSize)}px ${FONT_FAMILY}`] as const,
        );

      const hud = hudLayout(size, insets);
      for (const goal of goals) {
        const text = STRINGS.goalShort(goal);
        const width = await widthOf(text, TEXT_SIZE.label);
        for (const { cell, text: at } of hud.goals) {
          expect(at.x + width + GOAL_RIGHT_PADDING, text).toBeLessThanOrEqual(cell.x + cell.width);
        }
      }

      const { card, checklist } = cardLayout(size, insets);
      for (const goal of goals) {
        const text = STRINGS.goalSentence(goal);
        const width = await widthOf(text, TEXT_SIZE.label);
        for (const row of checklist) {
          expect(row.text.x + width + CHECK_RIGHT_PADDING, text).toBeLessThanOrEqual(card.x + card.width);
        }
      }

      const { buttons } = cardLayout(size, insets);
      for (const button of buttons) {
        const id = IDS.find((candidate) => candidate === button.id);
        if (!id) throw new Error(`unexpected ${button.id}`);
        const width = await widthOf(STRINGS[id], TEXT_SIZE.label);
        expect(width + 2 * BUTTON_LABEL_MARGIN, id).toBeLessThanOrEqual(button.width);
      }
    });
  }
});
