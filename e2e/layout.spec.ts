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
import { NEAR_SCORE } from '../src/render/utils/hud';
import { menuView, layerTexts } from '../src/render/utils/menuView';
import {
  cardLayout,
  confirmLayout,
  goalPills,
  hudLayout,
  iconLabel,
  LABEL_ICON,
  type Rect,
} from '../src/render/utils/layout';

const screen = { width: 640, height: 360 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SPEED_PADDING = 16;
// the half width of the piece on the counter
const COUNT_ICON_HALF = 13;
// the pill widths come from a per-digit estimate, so the real number gets less room than the other texts
const PILL_SLACK = 4;
const variants = [
  { name: '640x360', size: screen, insets: noInsets },
  { name: '640x360 notched', size: screen, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
  {
    name: '568x320 side notches',
    size: { width: 568, height: 320 },
    insets: { top: 0, right: 59, bottom: 21, left: 59 },
  },
];
const wideVariants = [
  { name: '844x390', size: { width: 844, height: 390 }, insets: noInsets },
  { name: '844x390 notched', size: { width: 844, height: 390 }, insets: { top: 24, right: 0, bottom: 16, left: 48 } },
];
const screenVariants = [...variants, ...wideVariants];
const allWorlds = [parseWorld(w1Json), parseWorld(w2Json)];
const levels = allWorlds.flatMap((world) => world.levels);
const goals = levels.flatMap((level) => level.stars);
const LINE_HEIGHT = 1.35;
const OUTCOMES: readonly Outcome[] = ['finished', 'flew-off', 'stalled', 'timeout'];
const LOCALES: readonly Locale[] = ['pl', 'en'];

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
  // every page round trip costs a few ms and the goal texts repeat across levels and rows
  const known = new Map<string, Promise<number>>();
  return (text, size) => {
    const font = `bold ${String(size)}px ${FONT_FAMILY}`;
    const key = `${font}|${text}`;
    const width =
      known.get(key) ??
      page.evaluate(
        ([label, style]) => {
          const context = document.createElement('canvas').getContext('2d');
          if (!context) throw new Error('no canvas');
          context.font = style;
          return context.measureText(label).width;
        },
        [text, font] as const,
      );
    known.set(key, width);
    return width;
  };
};

type Measure = (text: string, size: number) => Promise<number>;

// greedy word wrap, as Phaser wraps a text with advanced wrap on
const wrap = async (widthOf: Measure, text: string, size: number, width: number): Promise<string[]> => {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (await widthOf(`${last} ${word}`, size)) <= width)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
};

test.describe('build and result screens', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`fit every ${locale} text with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const widthOf = await measureWith(page);
        const hud = hudLayout(size, insets);
        for (const level of levels) {
          const views = level.stars.map((goal) => ({ goal, chip: STRINGS.goalChip(goal) }));
          const pills = goalPills(hud.goals, views);
          const last = pills.at(-1)?.rect;
          if (last) expect(hud.goals.x + hud.goals.width - (last.x + last.width), level.id).toBeGreaterThanOrEqual(0);
          for (const [i, pill] of pills.entries()) {
            const chip = views[i]?.chip ?? '';
            const width = await widthOf(chip, TEXT_SIZE.note);
            expect(pill.rect.x + pill.rect.width - (pill.text.x + width), chip).toBeGreaterThanOrEqual(PILL_SLACK);
          }
        }
        const count = STRINGS.pieceCount(MAX_PIECES, MAX_PIECES);
        const countHalf = (await widthOf(count, TEXT_SIZE.label)) / 2;
        expect(hud.countText.x - countHalf - (hud.countIcon.x + COUNT_ICON_HALF), 'count left').toBeGreaterThanOrEqual(
          PILL_SLACK,
        );
        expect(hud.count.x + hud.count.width - (hud.countText.x + countHalf), 'count right').toBeGreaterThanOrEqual(
          PILL_SLACK,
        );
        const speed = await widthOf(`199 ${STRINGS.speedUnit}`, TEXT_SIZE.speed);
        expect(hud.speed.width - SPEED_PADDING - speed, 'speed').toBeGreaterThanOrEqual(MIN_SLACK);

        const { card, title, score, scoreSize, rows, buttons } = cardLayout(size, insets);
        const column = { ...card, width: Math.min(...rows.map((row) => row.rect.x)) - card.x };
        const centred = async (text: string, fontSize: number, centreX: number, box: Rect): Promise<void> => {
          const half = (await widthOf(text, fontSize)) / 2;
          expect(centreX - half - box.x, `${text} left`).toBeGreaterThanOrEqual(MIN_SLACK);
          expect(box.x + box.width - (centreX + half), `${text} right`).toBeGreaterThanOrEqual(MIN_SLACK);
        };
        for (const label of OUTCOMES.map(STRINGS.outcome)) await centred(label, TEXT_SIZE.heading, title.x, column);
        await centred('9999', scoreSize, score.x, column);

        for (const row of rows) {
          for (const goal of goals) {
            const text = STRINGS.goalSentence(goal);
            const lines = await wrap(widthOf, text, TEXT_SIZE.note, row.wrap);
            expect(lines.length, text).toBeLessThanOrEqual(2);
            expect(row.rect.height - lines.length * TEXT_SIZE.note * LINE_HEIGHT, text).toBeGreaterThanOrEqual(0);
            for (const line of lines)
              expect(row.wrap - (await widthOf(line, TEXT_SIZE.note)), line).toBeGreaterThanOrEqual(0);
          }
          for (const goal of goals.filter((g) => g.type === 'minScore')) {
            // a close score misses less than the share of the goal past NEAR_SCORE, so at most this many whole points
            for (const text of [
              STRINGS.scoreTarget(goal.value),
              STRINGS.pointsMissing(Math.ceil(goal.value * (1 - NEAR_SCORE)) - 1),
            ]) {
              const width = await widthOf(text, TEXT_SIZE.note);
              expect(row.barWrap - width, `${text} on one line`).toBeGreaterThanOrEqual(0);
            }
          }
        }

        for (const button of buttons) {
          if (button.id !== 'levels' && button.id !== 'build' && button.id !== 'next') throw new Error(button.id);
          const width = await widthOf(STRINGS[button.id], TEXT_SIZE.label);
          const placed = iconLabel(button, width);
          const left = placed.icon ? placed.icon.x - LABEL_ICON.width / 2 : placed.label.x - width / 2;
          expect(left - button.x, `${button.id} left`).toBeGreaterThanOrEqual(MIN_SLACK);
          expect(button.x + button.width - (placed.label.x + width / 2), `${button.id} right`).toBeGreaterThanOrEqual(
            MIN_SLACK,
          );
        }
      });
    }
  }
});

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
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`fit their ${locale} rows inside the card with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const widthOf = await measureWith(page);
        const { card, banners, buttons, rows } = cardLayout(size, insets, undefined, 2);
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
          const rowsBottom = Math.max(...rows.map((row) => row.rect.y + row.rect.height));
          expect(rect.y, 'below the goal rows').toBeGreaterThanOrEqual(rowsBottom);
        }
      });
    }
  }
});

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
const menuStates: readonly (readonly [string, MenuState])[] = [
  ['home', HOME],
  ['world map', { screen: 'worldMap' }],
  ['level select', { screen: 'levelSelect', worldId: 'w1' }],
];

test.describe('menu screens', () => {
  for (const { name, size, insets } of screenVariants) {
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
            const rows = maxLines > 1 && wrapWidth ? await wrap(widthOf, spec.text, fontSize, wrapWidth) : [spec.text];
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
  for (const { name, size, insets } of screenVariants) {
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
