import { expect, test, type Page } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import w2Json from '../src/content/worlds/w2.json' with { type: 'json' };
import { MAX_PIECES } from '../src/core/draft';
import type { Outcome } from '../src/core';
import { parseWorld, type WorldDef } from '../src/core/levels';
import { freshProgress } from '../src/core/progress';
import { setLocale, type Locale } from '../src/render/locale';
import { STRINGS } from '../src/render/strings';
import { FONT_FAMILY, TEXT_SIZE } from '../src/render/theme';
import { FONT_SAMPLE, UI_FONT } from '../src/render/utils/fonts';
import { HOME, type MenuState } from '../src/render/utils/menuFlow';
import { TEASER } from '../src/content/teaser';
import type { TextSpec } from '../src/render/ui/types';
import { menuView, layerTexts } from '../src/render/utils/menuView';
import { cardLayout, confirmLayout, hudLayout, outcomeRow, type Rect } from '../src/render/utils/layout';

const screen = { width: 640, height: 360 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SPEED_PADDING = 16;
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
const OUTCOMES: readonly Outcome[] = ['finished', 'flew-off', 'stalled', 'timeout'];
const LOCALES: readonly Locale[] = ['pl', 'en'];
const IDS = ['levels', 'build', 'next'] as const;

// room left over after the padding, so a slightly wider font or a longer word still fits
const MIN_SLACK = 8;

const measureWith = async (page: Page): Promise<(text: string, size: number) => Promise<number>> => {
  await page.goto('/');
  await page.evaluate(
    async ([font, sample]) => {
      await document.fonts.load(font, sample);
      await document.fonts.ready;
      if (!document.fonts.check('bold 18px Nunito', sample)) throw new Error('bundled font not loaded');
    },
    [UI_FONT, FONT_SAMPLE] as const,
  );
  return (text, size) =>
    page.evaluate(
      ([label, font]) => {
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('no canvas');
        context.font = font;
        return context.measureText(label).width;
      },
      [text, `bold ${String(size)}px ${FONT_FAMILY}`] as const,
    );
};

for (const locale of LOCALES) {
  test(`every ${locale} label fits its panel with room to spare on a small landscape screen`, async ({ page }) => {
    setLocale(locale);
    const widthOf = await measureWith(page);
    const fits = async (text: string, size: number, centreX: number, panel: Rect): Promise<void> => {
      const half = (await widthOf(text, size)) / 2;
      expect(centreX - half - panel.x, `${text} left`).toBeGreaterThanOrEqual(MIN_SLACK);
      expect(panel.x + panel.width - (centreX + half), `${text} right`).toBeGreaterThanOrEqual(MIN_SLACK);
    };

    const hud = hudLayout(screen, noInsets);
    const count = STRINGS.pieceCount(MAX_PIECES, MAX_PIECES);
    await fits(count, TEXT_SIZE.body, hud.count.x + hud.count.width / 2, hud.count);
    const speed = await widthOf(`199 ${STRINGS.speedUnit}`, TEXT_SIZE.speed);
    expect(hud.speed.width - SPEED_PADDING - speed, 'speed').toBeGreaterThanOrEqual(MIN_SLACK);

    const { card, buttons, outcome, score } = cardLayout(screen, noInsets);
    await fits('9999', TEXT_SIZE.speed, score.x, card);
    for (const label of OUTCOMES.map(STRINGS.outcome)) {
      const width = await widthOf(label, TEXT_SIZE.body);
      const row = outcomeRow(outcome, width);
      expect(row.icon.x - 20 - card.x, label).toBeGreaterThanOrEqual(MIN_SLACK);
      expect(card.x + card.width - (row.label.x + width / 2), label).toBeGreaterThanOrEqual(MIN_SLACK);
    }
    for (const button of buttons) {
      const id = IDS.find((candidate) => candidate === button.id);
      if (!id) throw new Error(`unexpected ${button.id}`);
      await fits(STRINGS[id], TEXT_SIZE.label, button.x + button.width / 2, button);
    }
  });
}

test.describe('goal wording', () => {
  for (const { name, size, insets } of variants) {
    for (const locale of LOCALES) {
      test(`fits the ${locale} top bar goals and the result checklist with room to spare on ${name}`, async ({
        page,
      }) => {
        setLocale(locale);
        const widthOf = await measureWith(page);
        const hud = hudLayout(size, insets);
        for (const goal of goals) {
          const text = STRINGS.goalShort(goal);
          const width = await widthOf(text, TEXT_SIZE.label);
          for (const { cell, text: at } of hud.goals) {
            expect(cell.x + cell.width - (at.x + width + GOAL_RIGHT_PADDING), text).toBeGreaterThanOrEqual(MIN_SLACK);
          }
        }

        const { card, checklist, buttons } = cardLayout(size, insets);
        for (const goal of goals) {
          const text = STRINGS.goalSentence(goal);
          const width = await widthOf(text, TEXT_SIZE.label);
          for (const row of checklist) {
            expect(card.x + card.width - (row.text.x + width + CHECK_RIGHT_PADDING), text).toBeGreaterThanOrEqual(
              MIN_SLACK,
            );
          }
        }

        for (const button of buttons) {
          const id = IDS.find((candidate) => candidate === button.id);
          if (!id) throw new Error(`unexpected ${button.id}`);
          const width = await widthOf(STRINGS[id], TEXT_SIZE.label);
          expect(button.width - width - 2 * BUTTON_LABEL_MARGIN, id).toBeGreaterThanOrEqual(MIN_SLACK);
        }
      });
    }
  }
});

const allWorlds = [parseWorld(w1Json), parseWorld(w2Json)];
const rewardBanners = (): string[] =>
  [
    ...allWorlds.flatMap((w) => w.levels.flatMap((level) => (level.reward ? [level.reward] : []))),
    { kind: 'skin' as const, id: 'unknown-reward-id', when: 'complete' as const },
  ].map((reward) => STRINGS.rewardBanner(reward));
const unlockBanners = (): string[] => {
  const names = allWorlds.map(STRINGS.worldName);
  const widest = [...names].sort((a, b) => b.length - a.length)[0] ?? '';
  return [...names.map((name) => STRINGS.unlockBanner([name])), STRINGS.unlockBanner([widest, 'B', 'C'])];
};

test.describe('result banners', () => {
  for (const { name, size, insets } of variants) {
    for (const locale of LOCALES) {
      test(`fit their ${locale} rows inside the card with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const widthOf = await measureWith(page);
        const { card, banners, buttons, checklist } = cardLayout(size, insets, undefined, 2);
        expect(banners).toHaveLength(2);
        for (const text of [...rewardBanners(), ...unlockBanners()]) {
          const width = await widthOf(text, TEXT_SIZE.label);
          for (const rect of banners) {
            expect(rect.width - width, `${text} slack`).toBeGreaterThanOrEqual(2 * MIN_SLACK);
          }
        }
        for (const rect of banners) {
          expect(rect.x - card.x, 'card left').toBeGreaterThanOrEqual(MIN_SLACK);
          expect(card.x + card.width - (rect.x + rect.width), 'card right').toBeGreaterThanOrEqual(MIN_SLACK);
          expect(rect.y + rect.height, 'above buttons').toBeLessThanOrEqual(Math.min(...buttons.map((b) => b.y)));
          expect(rect.y, 'below checklist').toBeGreaterThan(Math.max(...checklist.map((row) => row.text.y)));
        }
      });
    }
  }
});

const LINE_HEIGHT = 1.35;
const world1 = parseWorld(w1Json);
const otherWorld = (id: string, order: number, name: string): WorldDef => ({
  ...world1,
  id,
  order,
  name,
  levels: world1.levels.map((level) => ({ ...level, id: `${id}-${level.id}` })),
  unlock: { minStars: 16 },
});
// the worlds of the store build with the largest star gap, plus the one coming soon
const menuWorlds = [world1, otherWorld('w2', 2, 'Park')];
const fullWorld1 = {
  ...freshProgress(),
  levels: Object.fromEntries(
    world1.levels.map((level) => [level.id, { stars: 3 as const, bestScore: 1, attempts: 1 }]),
  ),
};
const progresses = [freshProgress(), fullWorld1];
const menuVariants = [
  ...variants,
  { name: '844x390', size: { width: 844, height: 390 }, insets: noInsets },
  { name: '844x390 notched', size: { width: 844, height: 390 }, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
];
const menuStates: readonly (readonly [string, MenuState])[] = [
  ['home', HOME],
  ['world map', { screen: 'worldMap' }],
  ['level select', { screen: 'levelSelect', worldId: 'w1' }],
];

test.describe('menu screens', () => {
  for (const { name, size, insets } of menuVariants) {
    for (const [label, state] of menuStates) {
      for (const locale of LOCALES) {
        test(`fits every ${locale} text of the ${label} with room to spare on ${name}`, async ({ page }) => {
          setLocale(locale);
          const widthOf = await measureWith(page);
          const texts = progresses.flatMap((progress) =>
            layerTexts(menuView(state, menuWorlds, progress, size, insets, TEASER).base),
          );
          const checks = texts.map(async (spec: TextSpec) => {
            const { box, at, originX, size: fontSize, maxLines, wrapWidth } = spec;
            const words = spec.text.split(' ');
            const lines: string[] = [];
            for (const word of words) {
              const last = lines[lines.length - 1];
              if (
                maxLines > 1 &&
                wrapWidth &&
                last !== undefined &&
                (await widthOf(`${last} ${word}`, fontSize)) <= wrapWidth
              ) {
                lines[lines.length - 1] = `${last} ${word}`;
              } else if (maxLines > 1 && wrapWidth) lines.push(word);
            }
            const rows = maxLines > 1 && wrapWidth ? lines : [spec.text];
            expect(rows.length, spec.text).toBeLessThanOrEqual(maxLines);
            for (const row of rows) {
              const width = await widthOf(row, fontSize);
              const left = at.x - width * originX;
              expect(left - box.x, `${row} left`).toBeGreaterThanOrEqual(MIN_SLACK);
              expect(box.x + box.width - (left + width), `${row} right`).toBeGreaterThanOrEqual(MIN_SLACK);
            }
            const half = (rows.length * fontSize * LINE_HEIGHT) / 2;
            expect(at.y - half - box.y, `${spec.text} top`).toBeGreaterThanOrEqual(MIN_SLACK / 2);
            expect(box.y + box.height - (at.y + half), `${spec.text} bottom`).toBeGreaterThanOrEqual(MIN_SLACK / 2);
          });
          await Promise.all(checks);
        });
      }
    }
  }
});

test.describe('trash dialog', () => {
  for (const { name, size, insets } of menuVariants) {
    for (const locale of LOCALES) {
      test(`fits its ${locale} texts with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const widthOf = await measureWith(page);
        const fits = async (text: string, size: number, centreX: number, panel: Rect): Promise<void> => {
          const half = (await widthOf(text, size)) / 2;
          expect(centreX - half - panel.x, `${text} left`).toBeGreaterThanOrEqual(MIN_SLACK);
          expect(panel.x + panel.width - (centreX + half), `${text} right`).toBeGreaterThanOrEqual(MIN_SLACK);
        };
        const confirm = confirmLayout(size, insets);
        await fits(STRINGS.clearPrompt, TEXT_SIZE.heading, confirm.title.x, confirm.card);
        await fits(STRINGS.clearPieces(MAX_PIECES), TEXT_SIZE.note, confirm.body.x, confirm.card);
        for (const button of confirm.buttons) {
          await fits(STRINGS[button.id], TEXT_SIZE.label, button.x + button.width / 2, button);
        }
      });
    }
  }
});
