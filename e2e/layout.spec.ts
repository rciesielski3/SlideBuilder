import { expect, test, type Page } from '@playwright/test';
import w1Json from '../src/content/worlds/w1.json' with { type: 'json' };
import w2Json from '../src/content/worlds/w2.json' with { type: 'json' };
import w3Json from '../src/content/worlds/w3.json' with { type: 'json' };
import w4Json from '../src/content/worlds/w4.json' with { type: 'json' };
import { MAX_PIECES } from '../src/core/draft';
import type { Outcome } from '../src/core';
import { parseWorld } from '../src/core/levels';
import { freshProgress, type Progress } from '../src/core/progress';
import { setLocale, type Locale } from '../src/render/locale';
import { STRINGS } from '../src/render/strings';
import { FONT_FAMILY, TEXT_SIZE, UI } from '../src/render/theme';
import { FONT_SAMPLE, UI_FONT } from '../src/render/utils/fonts';
import { HOME, type MenuState } from '../src/render/utils/menuFlow';
import { mapCardCount, mapPageCount } from '../src/render/utils/mapPages';
import { TEASER } from '../src/content/teaser';
import type { IconSpec, TextSpec } from '../src/render/ui/types';
import { GAUGE } from '../src/render/utils/gauge';
import { NEAR_SCORE } from '../src/render/utils/hud';
import { menuView, layerTexts } from '../src/render/utils/menuView';
import { LOOK_TABS, lookLayout } from '../src/render/utils/lookLayout';
import { unlockDialog } from '../src/render/utils/lookView';
import { UNLOCK_STAR_RADIUS } from '../src/render/utils/lookLayout';
import {
  ICON_GAP,
  KEY_REACH,
  LOCK_REACH,
  starExtent,
  starReach,
  withinCentre,
  WORN_BADGE,
} from '../src/render/ui/items';
import { keyExtent } from '../src/render/ui/keyShape';
import { KEY_PILL, screenHeader } from '../src/render/ui/screen';
import { skinSource, visibleSkins } from '../src/core';
import { CATALOGUE } from '../src/content/skins';
import { MINE_GRANT, syntheticCatalogue } from '../src/render/testFixtures';
import { lookPageCount, shownSkins } from '../src/render/utils/lookPages';
import { t, type UiKey } from '../src/render/uiStrings';
import {
  cardLayout,
  confirmLayout,
  goalPills,
  hudLayout,
  iconLabel,
  LABEL_ICON,
  MIN_TARGET,
  rewardLayout,
  type Rect,
} from '../src/render/utils/layout';

const screen = { width: 640, height: 360 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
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
const allWorlds = [parseWorld(w1Json), parseWorld(w2Json), parseWorld(w3Json), parseWorld(w4Json)];
// the cards and windows of the things no level gives yet have to fit before one does
const wardrobeWorlds = [...allWorlds, MINE_GRANT];
const levels = allWorlds.flatMap((world) => world.levels);
const goals = levels.flatMap((level) => level.stars);
const LINE_HEIGHT = 1.35;
// the digits are sized by a fixed estimate, so the two margins of the counter may differ by this much
const MARGIN_TOLERANCE = 2;
const OUTCOMES: readonly Outcome[] = ['finished', 'flew-off', 'stalled', 'timeout'];
const LOCALES: readonly Locale[] = ['pl', 'en'];

// room left over after the padding, so a slightly wider font or a longer word still fits
const MIN_SLACK = 8;

type WidthRequest = readonly [text: string, size: number];
type WrapRequest = readonly [text: string, size: number, wrapWidth: number];

interface Metrics {
  readonly width: (text: string, size: number) => number;
  /** The lines of a text wrapped as Phaser wraps with advanced wrap on; each line is measured too. */
  readonly lines: (text: string, size: number, wrapWidth: number) => readonly string[];
}

// one page round trip per test: a round trip per text made the slower CI runner time out
const measureAll = async (
  page: Page,
  widths: readonly WidthRequest[],
  wraps: readonly WrapRequest[] = [],
): Promise<Metrics> => {
  await page.goto('/');
  const { measured, wrapped } = await page.evaluate(
    async ([font, sample, family, widthRequests, wrapRequests]) => {
      await document.fonts.load(font, sample);
      await document.fonts.ready;
      if (!document.fonts.check('bold 18px Nunito', sample)) throw new Error('bundled font not loaded');
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no canvas');
      const widthOf: Record<string, number> = {};
      const measure = (text: string, size: number): number => {
        const key = `${String(size)}|${text}`;
        context.font = `bold ${String(size)}px ${family}`;
        widthOf[key] ??= context.measureText(text).width;
        return widthOf[key];
      };
      for (const [text, size] of widthRequests) measure(text, size);
      const linesOf: Record<string, string[]> = {};
      for (const [text, size, wrapWidth] of wrapRequests) {
        // Phaser's advanced wrap: a line that fits whole stays; otherwise each word spends its width plus a trailing
        // space and the first that does not fit starts the next line. It splits at U+0020 only, so U+00A0 never breaks,
        // and a first word wider than the line is cut mid-word
        const lines: string[] = [];
        let rest = text.replace(/ +/g, ' ').trim();
        while (rest.length > 0) {
          if (measure(rest, size) < wrapWidth) {
            lines.push(rest);
            break;
          }
          const words = rest.split(' ');
          let room = wrapWidth;
          let taken = 0;
          while (taken < words.length) {
            const spent = measure(`${words[taken] ?? ''} `, size);
            if (spent > room) break;
            room -= spent;
            taken++;
          }
          if (taken === 0) {
            // a first word wider than the line is cut mid-word, as Phaser shaves letters off it until the rest fits
            const word = words[0] ?? '';
            let piece = `${word} `;
            while (piece.length > 0) {
              piece = piece.slice(0, -1);
              if (measure(piece, size) <= wrapWidth) break;
            }
            if (piece.length === 0) throw new Error(`wrap width ${String(wrapWidth)} is below one letter`);
            lines.push(piece);
            rest = [word.slice(piece.length), ...words.slice(1)].join(' ').trim();
            continue;
          }
          lines.push(words.slice(0, taken).join(' '));
          rest = words.slice(taken).join(' ');
        }
        for (const line of lines) measure(line, size);
        linesOf[`${String(size)}|${String(wrapWidth)}|${text}`] = lines;
      }
      return { measured: widthOf, wrapped: linesOf };
    },
    [UI_FONT, FONT_SAMPLE, FONT_FAMILY, widths, wraps] as const,
  );
  const known = <T>(record: Record<string, T>, key: string): T => {
    const value = record[key];
    if (value === undefined) throw new Error(`not measured: ${key}`);
    return value;
  };
  return {
    width: (text, size) => known(measured, `${String(size)}|${text}`),
    lines: (text, size, wrapWidth) => known(wrapped, `${String(size)}|${String(wrapWidth)}|${text}`),
  };
};

test.describe('build and result screens', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`fit every ${locale} text with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const hud = hudLayout(size, insets);
        const { card, title, score, scoreSize, rows, buttons } = cardLayout(size, insets);
        const chips = levels.flatMap((level) => level.stars.map(STRINGS.goalChip));
        const count = STRINGS.pieceCount(MAX_PIECES, MAX_PIECES);
        const speedText = '199';
        const outcomes = OUTCOMES.map(STRINGS.outcome);
        const sentences = goals.map(STRINGS.goalSentence);
        // a close score misses less than the share of the goal past NEAR_SCORE, so at most this many whole points
        const barLabels = goals.flatMap((goal) =>
          goal.type === 'minScore'
            ? [STRINGS.scoreTarget(goal.value), STRINGS.pointsMissing(Math.ceil(goal.value * (1 - NEAR_SCORE)) - 1)]
            : [],
        );
        const labels = buttons.map((button) => {
          if (button.id !== 'levels' && button.id !== 'build' && button.id !== 'next') throw new Error(button.id);
          return STRINGS[button.id];
        });
        const metrics = await measureAll(
          page,
          [
            ...chips.map((chip): WidthRequest => [chip, TEXT_SIZE.note]),
            [count, TEXT_SIZE.label],
            [speedText, TEXT_SIZE.gauge],
            [STRINGS.speedUnit, TEXT_SIZE.note],
            ...outcomes.map((label): WidthRequest => [label, TEXT_SIZE.heading]),
            ['9999', scoreSize],
            ...barLabels.map((label): WidthRequest => [label, TEXT_SIZE.note]),
            ...labels.map((label): WidthRequest => [label, TEXT_SIZE.label]),
          ],
          rows.flatMap((row) => sentences.map((text): WrapRequest => [text, TEXT_SIZE.note, row.wrap])),
        );
        const widthOf = metrics.width;
        for (const level of levels) {
          const views = level.stars.map((goal) => ({ goal, chip: STRINGS.goalChip(goal) }));
          const pills = goalPills(hud.goals, views);
          const last = pills.at(-1)?.rect;
          if (last) expect(hud.goals.x + hud.goals.width - (last.x + last.width), level.id).toBeGreaterThanOrEqual(0);
          for (const [i, pill] of pills.entries()) {
            const chip = views[i]?.chip ?? '';
            const width = widthOf(chip, TEXT_SIZE.note);
            expect(pill.rect.x + pill.rect.width - (pill.text.x + width), chip).toBeGreaterThanOrEqual(PILL_SLACK);
          }
        }
        const countHalf = widthOf(count, TEXT_SIZE.label) / 2;
        expect(hud.countText.x - countHalf - (hud.countIcon.x + COUNT_ICON_HALF), 'count left').toBeGreaterThanOrEqual(
          PILL_SLACK,
        );
        expect(hud.count.x + hud.count.width - (hud.countText.x + countHalf), 'count right').toBeGreaterThanOrEqual(
          PILL_SLACK,
        );
        const inner = GAUGE.arcRadius - GAUGE.arcWidth / 2;
        expect(inner - widthOf(speedText, TEXT_SIZE.gauge) / 2, 'speed in the dial').toBeGreaterThanOrEqual(PILL_SLACK);
        const labelBottom = GAUGE.labelOffset + TEXT_SIZE.note / 2;
        const chord = Math.sqrt((GAUGE.radius - GAUGE.outline) ** 2 - labelBottom ** 2);
        expect(chord - widthOf(STRINGS.speedUnit, TEXT_SIZE.note) / 2, 'unit in the dial').toBeGreaterThanOrEqual(
          PILL_SLACK,
        );

        const column = { ...card, width: Math.min(...rows.map((row) => row.rect.x)) - card.x };
        const centred = (text: string, fontSize: number, centreX: number, box: Rect): void => {
          const half = widthOf(text, fontSize) / 2;
          expect(centreX - half - box.x, `${text} left`).toBeGreaterThanOrEqual(MIN_SLACK);
          expect(box.x + box.width - (centreX + half), `${text} right`).toBeGreaterThanOrEqual(MIN_SLACK);
        };
        for (const label of outcomes) centred(label, TEXT_SIZE.heading, title.x, column);
        centred('9999', scoreSize, score.x, column);

        for (const row of rows) {
          for (const text of sentences) {
            const lines = metrics.lines(text, TEXT_SIZE.note, row.wrap);
            expect(lines.length, text).toBeLessThanOrEqual(2);
            expect(row.rect.height - lines.length * TEXT_SIZE.note * LINE_HEIGHT, text).toBeGreaterThanOrEqual(0);
            for (const line of lines) expect(row.wrap - widthOf(line, TEXT_SIZE.note), line).toBeGreaterThanOrEqual(0);
          }
          for (const text of barLabels) {
            expect(row.barWrap - widthOf(text, TEXT_SIZE.note), `${text} on one line`).toBeGreaterThanOrEqual(0);
          }
        }

        for (const [i, button] of buttons.entries()) {
          const width = widthOf(labels[i] ?? '', TEXT_SIZE.label);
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

// the smallest phone with a notch on both sides
const WINDOW_SCREEN = { size: { width: 568, height: 320 }, insets: { top: 0, right: 59, bottom: 21, left: 59 } };

test.describe('new world window', () => {
  for (const locale of LOCALES) {
    test(`fits every world and reward name, both titles and all button labels in ${locale} on 568x320 notched`, async ({
      page,
    }) => {
      setLocale(locale);
      const names = [
        ...allWorlds.map(STRINGS.worldName),
        ...CATALOGUE.skins.map(({ id }) => STRINGS.rewardName({ kind: 'skin', id, when: 'complete' })),
      ];
      const titles = [STRINGS.worldTitle, STRINGS.rewardTitle];
      const labels = [STRINGS.later, STRINGS.go, STRINGS.wear];
      const { width: widthOf } = await measureAll(page, [
        ...[...names, ...labels].map((text): WidthRequest => [text, TEXT_SIZE.label]),
        ...titles.map((text): WidthRequest => [text, TEXT_SIZE.heading]),
      ]);
      const { card, title, name, preview, buttons } = rewardLayout(WINDOW_SCREEN.size, WINDOW_SCREEN.insets, 'world');
      const fits = (text: string, size: number, room: number): void => {
        expect(room - widthOf(text, size), `${text} slack`).toBeGreaterThanOrEqual(2 * MIN_SLACK);
      };
      for (const text of names) fits(text, TEXT_SIZE.label, card.width);
      for (const text of titles) fits(text, TEXT_SIZE.heading, card.width);
      const [later, go] = buttons;
      if (!later || !go) throw new Error('expected two buttons');
      fits(STRINGS.later, TEXT_SIZE.label, later.width);
      for (const text of [STRINGS.go, STRINGS.wear]) fits(text, TEXT_SIZE.label, go.width);

      const half = (size: number): number => (size * LINE_HEIGHT) / 2;
      expect(title.y - half(TEXT_SIZE.heading), 'title in the card').toBeGreaterThanOrEqual(card.y);
      expect(title.y + half(TEXT_SIZE.heading), 'title above the picture').toBeLessThanOrEqual(preview.y);
      expect(preview.y + preview.height, 'picture above the name').toBeLessThanOrEqual(name.y - half(TEXT_SIZE.label));
      expect(name.y + half(TEXT_SIZE.label), 'name above the buttons').toBeLessThanOrEqual(later.y);
    });
  }
});

const world1 = parseWorld(w1Json);
// the four worlds of the store build, plus the new-world card
const menuWorlds = allWorlds;
const fullWorld1 = {
  ...freshProgress(),
  levels: Object.fromEntries(
    world1.levels.map((level) => [level.id, { stars: 3 as const, bestScore: 1, attempts: 1 }]),
  ),
};
const progresses = [freshProgress(), fullWorld1];
const menuStates: readonly (readonly [string, MenuState])[] = [
  ['home', HOME],
  ...Array.from({ length: mapPageCount(mapCardCount(menuWorlds, TEASER)) }, (_, page): readonly [string, MenuState] => [
    `world map page ${String(page + 1)}`,
    { screen: 'worldMap', page },
  ]),
  ['level select', { screen: 'levelSelect', worldId: 'w1' }],
  ['settings', { screen: 'settings', confirmingReset: false }],
  ['reset question', { screen: 'settings', confirmingReset: true }],
  ['grown-ups gate', { screen: 'gate', digits: '19' }],
  ['grown-ups gate, full year', { screen: 'gate', digits: '1987' }],
  ['grown-ups area', { screen: 'adults' }],
  ['about', { screen: 'about' }],
  ['privacy', { screen: 'privacy' }],
  ['licences', { screen: 'licences' }],
];

const expectTextsFit = async (page: Page, texts: readonly TextSpec[]): Promise<Metrics> => {
  const wraps = (spec: TextSpec): boolean => spec.maxLines > 1 && spec.wrapWidth !== undefined;
  const metrics = await measureAll(
    page,
    texts.filter((spec) => !wraps(spec)).map((spec): WidthRequest => [spec.text, spec.size]),
    texts.filter(wraps).map((spec): WrapRequest => [spec.text, spec.size, spec.wrapWidth ?? 0]),
  );
  for (const spec of texts) {
    const { box, at, originX, size: fontSize, maxLines, wrapWidth } = spec;
    const rows = wraps(spec) ? metrics.lines(spec.text, fontSize, wrapWidth ?? 0) : [spec.text];
    expect(rows.length, spec.text).toBeLessThanOrEqual(maxLines);
    for (const row of rows) {
      const width = metrics.width(row, fontSize);
      const left = at.x - width * originX;
      expect(left - box.x, `${row} left`).toBeGreaterThanOrEqual(MIN_SLACK);
      expect(box.x + box.width - (left + width), `${row} right`).toBeGreaterThanOrEqual(MIN_SLACK);
    }
    const half = (rows.length * fontSize * LINE_HEIGHT) / 2;
    expect(at.y - half - box.y, `${spec.text} top`).toBeGreaterThanOrEqual(MIN_SLACK / 2);
    expect(box.y + box.height - (at.y + half), `${spec.text} bottom`).toBeGreaterThanOrEqual(MIN_SLACK / 2);
  }
  return metrics;
};

test.describe('menu screens', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const [label, state] of menuStates) {
      for (const locale of LOCALES) {
        test(`fits every ${locale} text of the ${label} with room to spare on ${name}`, async ({ page }) => {
          setLocale(locale);
          const texts = progresses.flatMap((progress) => {
            const { base, dialog } = menuView(state, menuWorlds, progress, size, insets, TEASER, '10.10.10');
            return [base, ...(dialog ? [dialog] : [])].flatMap((layer) => layerTexts(layer));
          });
          await expectTextsFit(page, texts);
        });
      }
    }
  }
});

test.describe('settings with the sound and vibration switches', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`fits every ${locale} text with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const state: MenuState = { screen: 'settings', confirmingReset: false };
        const texts = progresses.flatMap((progress) =>
          layerTexts(
            menuView(state, menuWorlds, progress, size, insets, TEASER, '10.10.10', undefined, {
              sound: true,
              vibration: false,
            }).base,
          ),
        );
        await expectTextsFit(page, texts);
      });
    }
  }
});

// the cards show a name when the thing is owned and where it comes from when it is not, so both are checked
const everyReward = {
  ...freshProgress(),
  rewards: wardrobeWorlds.flatMap((world) =>
    world.levels.flatMap(({ reward }) => (reward ? [`${reward.kind}:${reward.id}`] : [])),
  ),
};

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const markRect = (icon: IconSpec): Rect => {
  const around = (side: number, above: number, below: number): Rect => ({
    x: icon.at.x - side,
    y: icon.at.y - above,
    width: 2 * side,
    height: above + below,
  });
  if (icon.kind === 'lock') {
    const scale = icon.scale ?? 1;
    return around(LOCK_REACH.side * scale, LOCK_REACH.above * scale, LOCK_REACH.below * scale);
  }
  if (icon.kind === 'star') {
    const { side, above, below } = starExtent(icon.radius);
    return around(side, above, below);
  }
  if (icon.kind !== 'worn') throw new Error(`no extent for ${icon.kind}`);
  const reach = WORN_BADGE.radius + WORN_BADGE.line / 2;
  return around(reach, reach, reach);
};
const lookVariants = [{ name: '568x320', size: { width: 568, height: 320 }, insets: noInsets }, ...screenVariants];

test.describe('look screen', () => {
  for (const { name, size, insets } of lookVariants) {
    for (const tab of ['head', 'top', 'hair'] as const) {
      for (const locale of LOCALES) {
        test(`fits every ${locale} text of the ${tab} tab with room to spare on ${name}`, async ({ page }) => {
          setLocale(locale);
          const worn = visibleSkins(CATALOGUE, wardrobeWorlds)
            .filter((skin) => skin.slot === tab)
            .map((skin) => ({
              ...everyReward,
              look: { ...everyReward.look, [tab]: skin.id },
            }));
          const pages = lookPageCount(shownSkins(CATALOGUE, wardrobeWorlds, tab).length, tab);
          const layers = [freshProgress(), everyReward, ...worn].flatMap((progress) =>
            Array.from(
              { length: pages },
              (_, page) => menuView({ screen: 'look', tab, page }, wardrobeWorlds, progress, size, insets).base,
            ),
          );
          const metrics = await expectTextsFit(
            page,
            layers.flatMap((layer) => layerTexts(layer)),
          );
          const cards = layers.flatMap((layer) => layer.items.filter((item) => item.id.startsWith('skin:')));
          for (const { id, texts, icons, picture } of cards) {
            const [spec] = texts;
            if (!spec || !picture) throw new Error(`${id} has no name or picture`);
            const rows =
              spec.maxLines > 1 && spec.wrapWidth !== undefined
                ? metrics.lines(spec.text, spec.size, spec.wrapWidth)
                : [spec.text];
            const width = Math.max(...rows.map((row) => metrics.width(row, spec.size)));
            const height = rows.length * spec.size * LINE_HEIGHT;
            const label = { x: spec.at.x - width * spec.originX, y: spec.at.y - height / 2, width, height };
            for (const icon of icons) {
              const mark = markRect(icon);
              expect(overlaps(mark, label), `${id} ${icon.kind} on ${spec.text}`).toBe(false);
              expect(overlaps(mark, picture.rect), `${id} ${icon.kind} on the picture`).toBe(false);
            }
          }
        });
      }
    }
  }
});

// the tabs share the width of the panel, so a fourth one leaves each less; the title gives way to the pager in the top bar
test.describe('look screen with a pager and four tabs', () => {
  const crowded = [
    { name: '568x320', size: { width: 568, height: 320 }, insets: noInsets },
    ...variants.filter(({ size }) => size.width === 568),
  ];
  const withKeys = { ...freshProgress(), packs: ['keys_3'] };
  for (const { name, size, insets } of crowded) {
    for (const locale of LOCALES) {
      test(`fits the ${locale} title, the key counter and four tabs with room to spare on ${name}`, async ({
        page,
      }) => {
        setLocale(locale);
        const tabs = lookLayout(size, insets, { tab: 'head', colours: 4, tabs: LOOK_TABS.length + 1, pages: 3 }).tabs;
        for (const rect of tabs) {
          expect(rect.width, 'tab width').toBeGreaterThanOrEqual(MIN_TARGET);
          expect(rect.height, 'tab height').toBeGreaterThanOrEqual(MIN_TARGET);
        }
        const names = LOOK_TABS.flatMap((id) =>
          tabs.map((rect) => withinCentre(t(`look.${id}` satisfies UiKey), 17, rect)),
        );
        const bar = menuView(
          { screen: 'look', tab: 'head', page: 1 },
          allWorlds,
          withKeys,
          size,
          insets,
          false,
          '',
          syntheticCatalogue({ head: 13 }),
        ).base;
        await expectTextsFit(page, [...names, ...layerTexts(bar)]);
      });
    }
  }
});

test.describe('trash dialog', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`fits its ${locale} texts with room to spare on ${name}`, async ({ page }) => {
        setLocale(locale);
        const confirm = confirmLayout(size, insets);
        const checks = [
          [STRINGS.clearPrompt, TEXT_SIZE.heading, confirm.title.x, confirm.card],
          [STRINGS.clearPieces(MAX_PIECES), TEXT_SIZE.note, confirm.body.x, confirm.card],
          ...confirm.buttons.map((b) => [STRINGS[b.id], TEXT_SIZE.label, b.x + b.width / 2, b] as const),
        ] as const;
        const { width: widthOf } = await measureAll(
          page,
          checks.map(([text, fontSize]): WidthRequest => [text, fontSize]),
        );
        for (const [text, fontSize, centreX, panel] of checks) {
          const half = widthOf(text, fontSize) / 2;
          expect(centreX - half - panel.x, `${text} left`).toBeGreaterThanOrEqual(MIN_SLACK);
          expect(panel.x + panel.width - (centreX + half), `${text} right`).toBeGreaterThanOrEqual(MIN_SLACK);
        }
      });
    }
  }
});

const inside = (inner: Rect, outer: Rect, slack = 0): boolean =>
  inner.x >= outer.x + slack &&
  inner.y >= outer.y + slack &&
  inner.x + inner.width <= outer.x + outer.width - slack &&
  inner.y + inner.height <= outer.y + outer.height - slack;

const unlockProgresses = [
  ['no key', freshProgress()],
  ['1 key', { ...freshProgress(), packs: ['keys_1'] }],
  ['4 keys', { ...freshProgress(), packs: ['keys_1', 'keys_3'] }],
] as const;
const lockedSkins = visibleSkins(CATALOGUE, wardrobeWorlds).filter((skin) => skin.free !== true);

test.describe('unlock dialog', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`keeps every ${locale} text and icon apart and inside the card on ${name}`, async ({ page }) => {
        setLocale(locale);
        const dialogs = unlockProgresses.flatMap(([label, progress]) =>
          lockedSkins.flatMap((skin) => {
            const layer = unlockDialog(skin.id, size, insets, progress, wardrobeWorlds);
            return layer ? [{ label, skin: skin.id, layer }] : [];
          }),
        );
        expect(dialogs.length).toBeGreaterThan(0);
        const specs = dialogs.flatMap(({ layer }) => layerTexts(layer));
        const wraps = (spec: TextSpec): boolean => spec.maxLines > 1 && spec.wrapWidth !== undefined;
        const whereOf = (skin: string): string => {
          const source = skinSource(wardrobeWorlds, skin);
          const world = wardrobeWorlds.find((w) => w.id === source?.worldId);
          if (!source || !world) throw new Error(`${skin} has no source`);
          return `${STRINGS.worldName(world)} ${String(source.levelIndex + 1)}`.replaceAll(' ', '\u00a0');
        };
        const wheres = dialogs.flatMap(({ skin, layer }): WidthRequest[] => {
          const size = layer.texts[1]?.size;
          return size === undefined || !skinSource(wardrobeWorlds, skin) ? [] : [[whereOf(skin), size]];
        });
        const metrics = await measureAll(
          page,
          [...specs.filter((spec) => !wraps(spec)).map((spec): WidthRequest => [spec.text, spec.size]), ...wheres],
          specs.filter(wraps).map((spec): WrapRequest => [spec.text, spec.size, spec.wrapWidth ?? 0]),
        );
        const textRect = (spec: TextSpec): Rect => {
          const rows = wraps(spec) ? metrics.lines(spec.text, spec.size, spec.wrapWidth ?? 0) : [spec.text];
          const width = Math.max(...rows.map((row) => metrics.width(row, spec.size)));
          const height = rows.length * spec.size * LINE_HEIGHT;
          return { x: spec.at.x - width * spec.originX, y: spec.at.y - height / 2, width, height };
        };
        const iconRect = (at: { x: number; y: number }, side: number): Rect => ({
          x: at.x - side / 2,
          y: at.y - side / 2,
          width: side,
          height: side,
        });
        for (const spec of specs.filter(wraps))
          expect(metrics.lines(spec.text, spec.size, spec.wrapWidth ?? 0).length, spec.text).toBeLessThanOrEqual(
            spec.maxLines,
          );
        for (const { label, skin, layer } of dialogs) {
          const who = `${skin} ${label}`;
          const card = layer.dialog;
          if (!card) throw new Error('no dialog');
          const where = whereOf(skin);
          const [levelText, keyText] = layer.texts.slice(1);
          if (!levelText) throw new Error('no level line');
          expect(
            metrics.width(where, levelText.size),
            `${who} ${where} fits the wrap width, so Phaser does not cut it mid-word`,
          ).toBeLessThanOrEqual(levelText.wrapWidth ?? 0);
          expect(
            metrics.lines(levelText.text, levelText.size, levelText.wrapWidth ?? 0).some((row) => row.endsWith(where)),
            `${who} ${where} on one line`,
          ).toBe(true);
          const rows = [
            [levelText, layer.icons.find((icon) => icon.kind === 'star'), starReach(UNLOCK_STAR_RADIUS)],
            ...(keyText ? [[keyText, layer.icons.find((icon) => icon.kind === 'key'), KEY_REACH.right] as const] : []),
          ] as const;
          expect(levelText.at.x, `${who} one text column`).toBe(keyText?.at.x ?? levelText.at.x);
          for (const [text, icon, reach] of rows) {
            expect(text.originX, `${who} ${text.text} starts at its column`).toBe(0);
            expect(text.align, `${who} ${text.text} lines align left`).toBe('left');
            expect(icon, `${who} icon of ${text.text}`).toBeDefined();
            expect(text.at.x - ((icon?.at.x ?? 0) + reach), `${who} gap before ${text.text}`).toBeCloseTo(ICON_GAP, 6);
          }
          const buttons = layer.items.filter((item) => item.event !== undefined);
          const useButton = buttons.find((item) => item.id === 'unlock:use');
          if (useButton)
            expect(
              useButton.icons.some((icon) => icon.kind === 'key'),
              `${who} key icon on the button`,
            ).toBe(true);
          const parts: [string, Rect][] = [
            ...layer.texts.map((spec): [string, Rect] => [spec.text, textRect(spec)]),
            ...layer.icons.map((icon, i): [string, Rect] => [`${icon.kind} ${String(i)}`, iconRect(icon.at, 28)]),
            ...layer.items.map((item): [string, Rect] => [item.id, item.rect]),
          ];
          for (const [part, rect] of parts) expect(inside(rect, card), `${who} ${part} inside the card`).toBe(true);
          for (const spec of layer.texts) {
            const rect = textRect(spec);
            expect(rect.x, `${who} ${spec.text} left`).toBeGreaterThanOrEqual(spec.box.x);
            expect(rect.x + rect.width, `${who} ${spec.text} right`).toBeLessThanOrEqual(
              spec.box.x + spec.box.width + 0.01,
            );
          }
          for (const [i, [a, ra]] of parts.entries())
            for (const [b, rb] of parts.slice(i + 1))
              expect(overlaps(ra, rb), `${who} ${a} and ${b} overlap`).toBe(false);
          for (const button of buttons) {
            expect(button.rect.height, `${who} ${button.id} height`).toBeGreaterThanOrEqual(MIN_TARGET);
            expect(button.rect.width, `${who} ${button.id} width`).toBeGreaterThanOrEqual(MIN_TARGET);
            const own = [
              ...button.texts.map(textRect),
              ...button.icons.map((icon) => iconRect(icon.kind === 'key' ? icon.at : button.rect, LABEL_ICON.width)),
            ];
            for (const rect of own) expect(inside(rect, button.rect), `${who} ${button.id} contents`).toBe(true);
            if (button.icons.length > 0)
              expect(overlaps(own[0] ?? button.rect, own[1] ?? button.rect), `${who} label and key`).toBe(false);
          }
        }
      });
    }
  }
});

test.describe('key counter', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`holds its key and number inside a pill flush with the panel in ${locale} on ${name}`, async ({ page }) => {
        setLocale(locale);
        const counted: readonly (readonly [string, readonly string[]])[] = [
          ['1', ['keys_1']],
          ['3', ['keys_3']],
          ['4', ['keys_1', 'keys_3']],
        ];
        const views = counted.map(([counter, packs]) => ({
          counter,
          base: menuView(
            { screen: 'look', tab: 'head', page: 0 },
            allWorlds,
            { ...freshProgress(), packs: [...packs] },
            size,
            insets,
          ).base,
        }));
        const spent = menuView(
          { screen: 'look', tab: 'head', page: 0 },
          allWorlds,
          { ...freshProgress(), packs: ['keys_3'], keyUnlocked: ['skin:cap'] },
          size,
          insets,
        ).base;
        const tenHeader = lookLayout(size, insets, { tab: 'head', colours: 5 }).header;
        const ten = { items: screenHeader(tenHeader, 'Look', '10', 'key').items };
        const cases = [
          ...views.map(({ counter, base }) => ({ counter, items: base.items })),
          { counter: '2', items: spent.items },
          { counter: '10', items: ten.items },
        ];
        const metrics = await measureAll(
          page,
          cases.map(({ counter }): WidthRequest => [counter, TEXT_SIZE.label]),
        );
        const panel = views[0]?.base.items.find((i) => i.id === 'panel')?.rect;
        if (!panel) throw new Error('no panel');
        const panelRight = panel.x + panel.width;
        for (const { counter, items } of cases) {
          const total = items.find((i) => i.id === 'total');
          const key = total?.icons[0];
          const text = total?.texts[0];
          if (!total || !key || !text) throw new Error(`no counter ${counter}`);
          const right = text.at.x + metrics.width(text.text, text.size);
          const before = key.at.x - KEY_REACH.left - total.rect.x;
          const after = total.rect.x + total.rect.width - right;
          expect(before, `${counter} margin before the key`).toBeGreaterThanOrEqual(KEY_PILL.margin);
          expect(after, `${counter} margin after the number`).toBeGreaterThanOrEqual(KEY_PILL.margin);
          expect(Math.abs(before - after), `${counter} equal margins`).toBeLessThanOrEqual(MARGIN_TOLERANCE);
          expect(text.at.x - (key.at.x + KEY_REACH.right), `${counter} gap`).toBeCloseTo(ICON_GAP, 6);
          expect(total.rect.x + total.rect.width, `${counter} flush with the panel`).toBeCloseTo(panelRight, 6);
          expect(total.rect.x + total.rect.width, `${counter} not past the panel`).toBeLessThanOrEqual(
            panelRight + 0.01,
          );
        }
      });
    }
  }
});

test.describe('wrap helper', () => {
  test('cuts a joined string that is wider than the line mid-word, so an over-wide one cannot pass as whole', async ({
    page,
  }) => {
    const where = 'Plac\u00a0zabaw\u00a03';
    const metrics = await measureAll(page, [[where, 18]], [[`Ukończ poziom ${where}`, 18, 60]]);
    const lines = metrics.lines(`Ukończ poziom ${where}`, 18, 60);
    expect(metrics.width(where, 18)).toBeGreaterThan(60);
    expect(lines.some((line) => line.endsWith(where))).toBe(false);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.join('').replaceAll(' ', '')).toBe(`Ukończpoziom${where}`.replaceAll(' ', ''));
  });
});

const ALL_REWARDS = [
  'skin:cap',
  'skin:hoodie',
  'skin:ponytail',
  'skin:explorer-hat',
  'skin:pompom-hat',
  'skin:emo',
  'skin:bald',
];
const keysProgresses: readonly (readonly [string, Progress])[] = [
  ['fresh', freshProgress()],
  ['1 key owned', { ...freshProgress(), packs: ['keys_1'] }],
  ['4 keys owned', { ...freshProgress(), packs: ['keys_1', 'keys_3'] }],
  ['refunded', { ...freshProgress(), keyUnlocked: ['skin:cap'] }],
  ['refunded with a pack', { ...freshProgress(), packs: ['keys_1'], keyUnlocked: ['skin:cap', 'skin:emo'] }],
  ['two things left', { ...freshProgress(), rewards: ALL_REWARDS.slice(0, 5) }],
  ['keys cover the rest', { ...freshProgress(), packs: ['keys_1', 'keys_3'], rewards: ALL_REWARDS.slice(0, 2) }],
  ['nothing left', { ...freshProgress(), rewards: ALL_REWARDS }],
  ['every item owned', { ...freshProgress(), packs: ['keys_all'] }],
];
// what Google Play sends: the currency symbol before or after, thousands separators, a wide currency code
const PRICE_SETS: readonly Record<string, string>[] = [
  { keys_1: '4,99 zł', keys_3: '9,99 zł', keys_all: '19,99 zł' },
  { keys_1: 'US$4.99', keys_3: 'US$9.99', keys_all: 'US$19.99' },
  { keys_1: '€4.99', keys_3: '€9.99', keys_all: '€19.99' },
  { keys_1: 'CHF 4.00', keys_3: 'CHF 9.00', keys_all: 'CHF 19.00' },
  { keys_1: '₹49.00', keys_3: '₹249.00', keys_all: '₹449.00' },
  { keys_1: '1 999,99 ¥', keys_3: '12 999,99 ¥', keys_all: '129 999,99 ¥' },
];
const MESSAGES = ['keys.pending', 'keys.offline', 'keys.failed', 'keys.restored', 'keys.notFound'] as const;

const keyCases = (): readonly { readonly label: string; readonly state: MenuState; readonly progress: Progress }[] =>
  keysProgresses.flatMap(([name, progress]) => {
    const ready = (prices: Record<string, string>, extra: Partial<MenuState & { screen: 'keys' }> = {}): MenuState => ({
      screen: 'keys',
      prices: { status: 'ready', prices },
      busy: false,
      ...extra,
    });
    const waiting = (
      status: 'loading' | 'unavailable',
      busy: boolean,
      message?: (typeof MESSAGES)[number],
    ): MenuState => ({ screen: 'keys', prices: { status }, busy, ...(message && { message }) });
    return [
      ...PRICE_SETS.map((prices, i) => ({ label: `${name}, prices ${String(i)}`, state: ready(prices), progress })),
      { label: `${name}, busy`, state: ready(PRICE_SETS[0] ?? {}, { busy: true }), progress },
      { label: `${name}, partial prices`, state: ready({ keys_3: '9,99 zł' }), progress },
      ...(['loading', 'unavailable'] as const).flatMap((status) => [
        {
          label: `${name}, ${status}`,
          state: waiting(status, false),
          progress,
        },
        {
          label: `${name}, ${status}, busy`,
          state: waiting(status, true),
          progress,
        },
      ]),
      ...MESSAGES.flatMap((message) =>
        [PRICE_SETS[2] ?? {}].map((prices) => ({
          label: `${name}, ${message}`,
          state: ready(prices, { message }),
          progress,
        })),
      ),
      // a purchase needs the prices, so only what a restore says can meet an unavailable price list
      ...(['keys.offline', 'keys.restored', 'keys.notFound'] as const).map((message) => ({
        label: `${name}, ${message}, unavailable`,
        state: waiting('unavailable', false, message),
        progress,
      })),
    ];
  });

test.describe('keys screen', () => {
  for (const { name, size, insets } of screenVariants) {
    for (const locale of LOCALES) {
      test(`keeps every ${locale} text, button and key apart and inside its card or panel on ${name}`, async ({
        page,
      }) => {
        setLocale(locale);
        const cases = keyCases();
        const views = cases.map(({ label, state, progress }) => ({
          label,
          view: menuView(state, allWorlds, progress, size, insets),
        }));
        const specs = views.flatMap(({ view }) => layerTexts(view.base));
        const wraps = (spec: TextSpec): boolean => spec.maxLines > 1 && spec.wrapWidth !== undefined;
        const metrics = await measureAll(
          page,
          specs.filter((spec) => !wraps(spec)).map((spec): WidthRequest => [spec.text, spec.size]),
          specs.filter(wraps).map((spec): WrapRequest => [spec.text, spec.size, spec.wrapWidth ?? 0]),
        );
        const rowsOf = (spec: TextSpec): readonly string[] =>
          wraps(spec) ? metrics.lines(spec.text, spec.size, spec.wrapWidth ?? 0) : [spec.text];
        const textRect = (spec: TextSpec): Rect => {
          const rows = rowsOf(spec);
          const width = Math.max(...rows.map((row) => metrics.width(row, spec.size)));
          const height = rows.length * spec.size * LINE_HEIGHT;
          return { x: spec.at.x - width * spec.originX, y: spec.at.y - height / 2, width, height };
        };
        const keyRect = ({ at, scale = 1 }: { at: { x: number; y: number }; scale?: number }): Rect => {
          const extent = keyExtent(scale);
          return {
            x: at.x - extent.left,
            y: at.y - extent.up,
            width: extent.left + extent.right,
            height: extent.up + extent.down,
          };
        };
        const safeBox = {
          x: Math.max(0, insets.left),
          y: Math.max(0, insets.top),
          width: size.width - insets.left - insets.right,
          height: size.height - insets.top - insets.bottom,
        };
        for (const { label, view } of views) {
          const items = view.base.items;
          const panel = items.find((i) => i.id === 'panel')?.rect;
          if (!panel) throw new Error('no panel');
          const who = label;
          expect(inside(panel, safeBox), `${who} panel inside the safe area`).toBe(true);
          for (const spec of view.base.texts) {
            expect(rowsOf(spec).length, `${who} ${spec.text} lines`).toBeLessThanOrEqual(spec.maxLines);
            for (const row of rowsOf(spec)) {
              const width = metrics.width(row, spec.size);
              const left = spec.at.x - width * spec.originX;
              expect(left - spec.box.x, `${who} ${row} left`).toBeGreaterThanOrEqual(MIN_SLACK);
              expect(spec.box.x + spec.box.width - (left + width), `${who} ${row} right`).toBeGreaterThanOrEqual(
                MIN_SLACK,
              );
            }
            expect(inside(textRect(spec), panel), `${who} ${spec.text} inside the panel`).toBe(true);
          }
          const header = items.filter((i) => ['back', 'title', 'total'].includes(i.id));
          const cards = items.filter((i) => i.id.startsWith('pack:'));
          expect(cards).toHaveLength(3);
          const buttons = items.filter((i) => i.event !== undefined && !header.includes(i));
          const faces = items.filter((i) => i.id.startsWith('buy:') || i.id === 'restore' || i.id === 'retry');
          for (const card of cards) {
            expect(inside(card.rect, panel), `${who} ${card.id} inside the panel`).toBe(true);
            const own = card.id.replace('pack:', 'buy:');
            const face = faces.find((f) => f.id === own);
            const pictures = items.filter((i) => i.id.startsWith(`picture:${card.id.replace('pack:', '')}:`));
            const members: [string, Rect][] = [
              ...card.texts.map((spec): [string, Rect] => [spec.text, textRect(spec)]),
              ...card.icons.map((icon, i): [string, Rect] => [`key ${String(i)}`, keyRect(icon)]),
              ...pictures.map((picture): [string, Rect] => [picture.id, picture.rect]),
              ...(face ? [[face.id, face.rect] as [string, Rect]] : []),
            ];
            for (const [part, rect] of members)
              expect(inside(rect, card.rect), `${who} ${card.id} ${part} inside the card`).toBe(true);
            for (const [i, [a, ra]] of members.entries())
              for (const [b, rb] of members.slice(i + 1))
                expect(overlaps(ra, rb), `${who} ${card.id}: ${a} and ${b} overlap`).toBe(false);
            if (card.icons.length > 0)
              expect(card.icons.length, `${who} ${card.id} keys`).toBe(card.id === 'pack:keys_1' ? 1 : 3);
            if (pictures.length > 0) expect(pictures, `${who} ${card.id} pictures`).toHaveLength(3);
            if (card.id === 'pack:keys_all')
              expect(card.icons, `${who} no keys on the card of every item`).toHaveLength(0);
          }
          for (const face of faces) {
            expect(face.rect.height, `${who} ${face.id} height`).toBeGreaterThanOrEqual(MIN_TARGET);
            expect(face.rect.width, `${who} ${face.id} width`).toBeGreaterThanOrEqual(MIN_TARGET);
            expect(inside(face.rect, panel), `${who} ${face.id} inside the panel`).toBe(true);
            for (const spec of face.texts) {
              expect(inside(textRect(spec), face.rect), `${who} ${face.id} ${spec.text} inside`).toBe(true);
              for (const row of rowsOf(spec)) {
                const width = metrics.width(row, spec.size);
                expect(face.rect.width - width, `${who} ${face.id} ${row} room`).toBeGreaterThanOrEqual(2 * MIN_SLACK);
              }
            }
          }
          for (const button of buttons) {
            expect(button.rect.height, `${who} ${button.id} height`).toBeGreaterThanOrEqual(MIN_TARGET);
            expect(button.rect.width, `${who} ${button.id} width`).toBeGreaterThanOrEqual(MIN_TARGET);
          }
          // the cards, the status row and the notes stand in their own bands
          const bands: [string, Rect][] = [
            ...cards.map((card): [string, Rect] => [card.id, card.rect]),
            ...['restore', 'retry'].flatMap((id) => {
              const item = items.find((i) => i.id === id);
              return item ? [[id, item.rect] as [string, Rect]] : [];
            }),
            ...view.base.texts
              .filter((spec) => spec.originX === 0 || spec.maxLines === 1)
              .map((spec): [string, Rect] => [spec.text, textRect(spec)]),
          ];
          for (const [i, [a, ra]] of bands.entries())
            for (const [b, rb] of bands.slice(i + 1))
              expect(overlaps(ra, rb), `${who} ${a} and ${b} overlap`).toBe(false);
          // the buttons beside the status line stand clear of the cards and the notes, lips included
          const notes = view.base.texts.find((spec) => spec.text.startsWith('*'));
          if (!notes) throw new Error(`${who} no notes`);
          const cardsBottom = Math.max(...cards.map((card) => card.rect.y + card.rect.height)) + UI.lip;
          for (const id of ['restore', 'retry']) {
            const button = items.find((i) => i.id === id);
            if (!button) continue;
            expect(button.rect.y - cardsBottom, `${who} ${id} from the cards`).toBeGreaterThanOrEqual(8);
            expect(
              textRect(notes).y - (button.rect.y + button.rect.height + UI.lip),
              `${who} ${id} from the notes`,
            ).toBeGreaterThanOrEqual(8);
            expect(button.rect.height, `${who} ${id} touch height`).toBeGreaterThanOrEqual(48);
            const label = button.texts[0];
            if (label && size.width >= 640) expect(rowsOf(label), `${who} ${id} label on one line`).toHaveLength(1);
          }
          // no button is empty: a price that is missing says so, and the notes open with the footnote star
          for (const face of faces)
            expect(face.texts.map((spec) => spec.text).join(''), `${who} ${face.id} is empty`).not.toBe('');
          for (const row of rowsOf(notes)) expect(row, `${who} lone asterisk`).not.toMatch(/\*$/);
          expect(notes.text.startsWith('*\u00a0'), `${who} notes start with the star`).toBe(true);
          // the lead and the counter line are on the panel, not on a card
          for (const spec of view.base.texts)
            for (const card of cards)
              expect(
                overlaps(textRect(spec), card.rect) && !card.texts.includes(spec),
                `${who} ${spec.text} on ${card.id}`,
              ).toBe(false);
          // the counter hugs its content and ends where the panel ends
          const total = items.find((i) => i.id === 'total');
          if (total) {
            const key = total.icons[0];
            const text = total.texts[0];
            if (!key || !text) throw new Error('no counter content');
            const right = text.at.x + metrics.width(text.text, text.size);
            expect(key.at.x - KEY_REACH.left - total.rect.x, `${who} margin before the key`).toBeGreaterThanOrEqual(
              KEY_PILL.margin,
            );
            expect(total.rect.x + total.rect.width - right, `${who} margin after the number`).toBeGreaterThanOrEqual(
              KEY_PILL.margin,
            );
            expect(total.rect.x + total.rect.width, `${who} flush with the panel`).toBeCloseTo(
              panel.x + panel.width,
              6,
            );
          }
        }
      });
    }
  }
});
