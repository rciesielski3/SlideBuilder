import {
  hasProgressToReset,
  isLevelUnlocked,
  isWorldUnlocked,
  levelStars,
  maxStars,
  missingStars,
  rewardKey,
  totalStars,
} from '../../core';
import type { LevelDef, Point, Progress, WorldDef } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { STRINGS } from '../strings';
import { PALETTE, TEXT_SIZE, UI } from '../theme';
import { cardItem } from '../ui/card';
import {
  afterStar,
  buttonItem,
  centre,
  centred,
  FRAME,
  giftExtent,
  LINE_HEIGHT,
  LOCK_REACH,
  MARK_GAP,
  rowBox,
  starExtent,
} from '../ui/items';
import { screenHeader } from '../ui/screen';
import type { IconSpec, MenuItem, MenuLayer, MenuView, TextSpec } from '../ui/types';
import { gearRect, lookRect } from './settingsLayout';
import { keysView } from './keysView';
import { lookView, unlockDialog } from './lookView';
import { aboutView, adultsView, gateDialog, pageView, resetDialog, settingsView } from './settingsView';
import { homeLayout, levelSelectLayout, worldMapLayout, type Rect } from './layout';
import { CARDS_PER_PAGE, clampMapPage, mapCardCount, mapPageCount } from './mapPages';
import type { MenuEvent, MenuState } from './menuFlow';
import type { Size } from './view';

const PREVIEW_INSET = 10;
const BODY_HEIGHT = { roomy: 72, narrow: 80 } as const;
const BAR = { inset: 16, height: 10 } as const;
// a name and its counter share one row on a card this wide; narrower cards stack them
const ROOMY_CARD = 220;
// below this the longest English world name only fits a card in the smaller size
const FULL_NAME_CARD = 160;
const NAME_SIZE = { full: 20, small: 15 } as const;
const COUNT_SIZE = 15;
const nameSize = (width: number): number => (width >= FULL_NAME_CARD ? NAME_SIZE.full : NAME_SIZE.small);
// `room` is what the "?" keeps free of its frame, above and below together
const SIGN = { size: 56, room: 8 } as const;
const COUNT = { star: 9, roomyStar: 72, narrowStar: 24, roomyWidth: 84 } as const;
const BODY_ROWS = { roomy: { name: 22, bar: 45 }, narrow: { name: 19, count: 44, bar: 66 }, soon: 50 } as const;
// three stars at `pitch` radii apart take `fit` radii of the cell's width, with a margin
const CELL = {
  number: 0.44,
  stars: 0.775,
  digit: 42,
  digitShare: 0.35,
  star: 13,
  starShare: 0.105,
  pitch: 2.3,
  fit: 8,
};
// the gift waits in the top corner, above the number; it is `share` of the card height up to `compact` tall, then
// grows by `growth` per dp of extra height, capped at `max`
export const GIFT = {
  share: 0.15,
  compact: 85,
  growth: 0.3,
  max: 27,
  star: 0.38,
  gap: 3,
} as const;

export const giftSize = (cardHeight: number): number =>
  Math.min(GIFT.max, cardHeight * GIFT.share + GIFT.growth * Math.max(0, cardHeight - GIFT.compact));
// the padlock hangs this far below the number and keeps this far from the card's bottom edge
const LOCK_GAP = { number: 3, bottom: 4 } as const;
const DOT = { spread: 5 } as const;
const PLAY_LABEL_SIZE = 32;
const TITLE_OUTLINE = { width: 10, shadow: 5 } as const;

const EMPTY: MenuLayer = { items: [], texts: [], icons: [] };

// a narrow card stacks the counter under the name, so its body is taller to keep the star off the bar
const bodyHeight = (rect: Rect): number => (rect.width >= ROOMY_CARD ? BODY_HEIGHT.roomy : BODY_HEIGHT.narrow);

const leftText = (text: string, size: number, box: Rect, x: number, y: number, colour: number): TextSpec => ({
  ...centred(text, size, box, { x, y }, colour),
  originX: 0,
});

const homeView = (screen: Size, safe: Insets): MenuLayer => {
  const gear = gearRect(screen, safe);
  const look = lookRect(screen, safe);
  const { title, titleSizes, titleBox, play, playIcon, playLabel, playText } = homeLayout(screen, safe);
  const lines = [
    [STRINGS.titleTop, PALETTE.surface],
    [STRINGS.titleBottom, PALETTE.star],
  ] as const;
  return {
    items: [
      {
        id: 'play',
        rect: play,
        look: 'selected',
        event: { type: 'play' },
        texts: [centred(STRINGS.play, PLAY_LABEL_SIZE, playLabel, playText, PALETTE.goIcon)],
        icons: [{ kind: 'play', at: playIcon }],
      },
      buttonItem('look', look, { type: 'look' }, [], [{ kind: 'shirt', at: centre(look) }]),
      buttonItem('settings', gear, { type: 'settings' }, [], [{ kind: 'gear', at: centre(gear) }]),
    ],
    texts: lines.map(([text, colour], i) => ({
      text,
      size: titleSizes[i] ?? TEXT_SIZE.score,
      colour,
      at: title[i] ?? title[0] ?? { x: 0, y: 0 },
      originX: 0,
      box: titleBox,
      maxLines: 1,
      outline: TITLE_OUTLINE,
      angle: -4,
    })),
    icons: [],
  };
};

interface CardBody {
  readonly texts: TextSpec[];
  readonly icons: IconSpec[];
  readonly bar: Rect;
}

// the box a text stays in keeps the same distance from the card's edge on both sides, `inset` less the room the text keeps
const narrowBox = (rect: Rect, y: number, size: number): Rect =>
  rowBox(rect.x + BAR.inset - UI.radius / 2, rect.width - 2 * (BAR.inset - UI.radius / 2), y, size);

// name and star counter under the preview: on one row on a roomy card, stacked on a narrow one
const cardBody = (rect: Rect, name: string, count: string, colour: number, filledStar: boolean): CardBody => {
  const top = rect.y + rect.height - bodyHeight(rect);
  const right = rect.x + rect.width;
  const nameX = rect.x + BAR.inset;
  const barRect = (row: number): Rect => ({
    x: nameX,
    y: top + row - BAR.height / 2,
    width: rect.width - 2 * BAR.inset,
    height: BAR.height,
  });
  const star = (x: number, y: number): IconSpec => ({
    kind: 'star',
    filled: filledStar,
    radius: COUNT.star,
    at: { x, y },
  });
  if (rect.width >= ROOMY_CARD) {
    const y = top + BODY_ROWS.roomy.name;
    const nameBox = rowBox(rect.x + UI.radius / 2, rect.width - UI.radius / 2 - COUNT.roomyWidth, y, NAME_SIZE.full);
    const countBox = rowBox(right - COUNT.roomyWidth, COUNT.roomyWidth, y, COUNT_SIZE);
    return {
      texts: [
        leftText(name, NAME_SIZE.full, nameBox, nameX, y, colour),
        leftText(count, COUNT_SIZE, countBox, afterStar(right - COUNT.roomyStar, COUNT.star), y, colour),
      ],
      icons: [star(right - COUNT.roomyStar, y)],
      bar: barRect(BODY_ROWS.roomy.bar),
    };
  }
  const size = nameSize(rect.width);
  const { name: nameY, count: countY, bar } = BODY_ROWS.narrow;
  const box = (y: number, textSize: number): Rect => narrowBox(rect, top + y, textSize);
  return {
    texts: [
      leftText(name, size, box(nameY, size), nameX, top + nameY, colour),
      leftText(
        count,
        COUNT_SIZE,
        box(countY, COUNT_SIZE),
        afterStar(rect.x + COUNT.narrowStar, COUNT.star),
        top + countY,
        colour,
      ),
    ],
    icons: [star(rect.x + COUNT.narrowStar, top + countY)],
    bar: barRect(bar),
  };
};

const previewRect = (rect: Rect): Rect => ({
  x: rect.x + PREVIEW_INSET,
  y: rect.y + PREVIEW_INSET,
  width: rect.width - 2 * PREVIEW_INSET,
  height: rect.height - bodyHeight(rect) - PREVIEW_INSET,
});

const worldCard = (world: WorldDef, rect: Rect, worlds: readonly WorldDef[], progress: Progress): MenuItem => {
  const missing = missingStars(worlds, world.id, progress);
  const base = { id: `world:${world.id}`, rect, event: { type: 'world', worldId: world.id } } as const;
  const name = STRINGS.worldName(world);
  const preview = previewRect(rect);
  if (missing > 0) {
    const need = world.unlock.minStars;
    const body = cardBody(rect, name, STRINGS.starCount(need - missing, need), PALETTE.muted, false);
    return cardItem({
      ...base,
      state: 'locked',
      missing,
      bar: { rect: body.bar, fraction: (need - missing) / need },
      preview: { rect: preview, theme: world.theme, muted: true, rider: false },
      texts: body.texts,
      icons: [{ kind: 'lock', disc: true, at: centre(preview) }, ...body.icons],
    });
  }
  const stars = totalStars(progress, [world]);
  const max = maxStars(world);
  const body = cardBody(rect, name, STRINGS.starCount(stars, max), PALETTE.ink, true);
  return cardItem({
    ...base,
    state: 'available',
    stars,
    bar: { rect: body.bar, fraction: stars / max },
    preview: { rect: preview, theme: world.theme, muted: false, rider: true },
    texts: body.texts,
    icons: body.icons,
  });
};

const teaserCard = (rect: Rect): MenuItem => {
  const top = rect.y + rect.height - bodyHeight(rect);
  const nameY = top + (rect.width >= ROOMY_CARD ? BODY_ROWS.roomy.name : BODY_ROWS.narrow.name);
  const soonY = top + BODY_ROWS.soon;
  const size = nameSize(rect.width);
  const x = rect.x + BAR.inset;
  const sign = previewRect(rect);
  return cardItem({
    id: 'soon',
    rect,
    state: 'soon',
    texts: [
      centred(
        '?',
        Math.min(SIGN.size, Math.floor((sign.height - SIGN.room) / LINE_HEIGHT)),
        sign,
        centre(sign),
        PALETTE.muted,
      ),
      leftText(STRINGS.newWorld, size, narrowBox(rect, nameY, size), x, nameY, PALETTE.muted),
      leftText(STRINGS.soon, COUNT_SIZE, narrowBox(rect, soonY, COUNT_SIZE), x, soonY, PALETTE.muted),
    ],
    icons: [],
  });
};

// two dots in each gap between neighbouring cards, at half their height
const dotsBetween = (slots: readonly Rect[], gap: number): IconSpec[] =>
  slots.slice(1).flatMap((slot) => {
    const x = slot.x - gap / 2;
    const y = slot.y + slot.height / 2;
    return [-1, 1].map((side) => ({ kind: 'dot' as const, at: { x: x + side * DOT.spread, y } }));
  });

/** What one page of the world map holds; the header and the pager stay put around it. */
export const worldMapPage = (
  worlds: readonly WorldDef[],
  progress: Progress,
  screen: Size,
  safe: Insets,
  teaser: boolean,
  page: number,
): MenuLayer => {
  const count = mapCardCount(worlds, teaser);
  const { slots, gap } = worldMapLayout(screen, safe, count);
  const first = clampMapPage(page, count) * CARDS_PER_PAGE;
  const items = slots.flatMap((rect, i) => {
    const world = worlds[first + i];
    if (world) return [worldCard(world, rect, worlds, progress)];
    return teaser && first + i === worlds.length ? [teaserCard(rect)] : [];
  });
  return { items, texts: [], icons: dotsBetween(slots.slice(0, items.length), gap) };
};

const pageArrow = (id: string, rect: Rect, page: number, kind: 'back' | 'forward'): MenuItem =>
  buttonItem(id, rect, { type: 'mapPage', page }, [], [{ kind, at: centre(rect) }]);

export const worldMapChrome = (
  worlds: readonly WorldDef[],
  progress: Progress,
  screen: Size,
  safe: Insets,
  teaser: boolean,
  page: number,
): MenuLayer => {
  const count = mapCardCount(worlds, teaser);
  const { header, pager } = worldMapLayout(screen, safe, count);
  const head = screenHeader(header, STRINGS.worlds, String(totalStars(progress, worlds)));
  if (!pager) return { ...head, wash: true };
  const current = clampMapPage(page, count);
  const arrows = [
    ...(current > 0 ? [pageArrow('page:prev', pager.prev, current - 1, 'back')] : []),
    ...(current < mapPageCount(count) - 1 ? [pageArrow('page:next', pager.next, current + 1, 'forward')] : []),
  ];
  return {
    items: [...head.items, ...arrows],
    texts: [],
    icons: pager.dots.map((at, i) => ({ kind: 'pageDot', at, current: i === current })),
    wash: true,
  };
};

const worldMapView = (...args: Parameters<typeof worldMapPage>): MenuLayer => {
  const chrome = worldMapChrome(...args);
  const page = worldMapPage(...args);
  return { ...chrome, items: [...chrome.items, ...page.items], icons: [...page.icons, ...chrome.icons] };
};

const cellStars = (rect: Rect, stars: number): IconSpec[] => {
  const radius = Math.min(CELL.star, rect.height * CELL.starShare, rect.width / CELL.fit);
  const middle = rect.x + rect.width / 2;
  const y = rect.y + rect.height * CELL.stars;
  return [-1, 0, 1].map((i) => ({
    kind: 'star',
    filled: i < stars - 1,
    radius,
    at: { x: middle + i * radius * CELL.pitch, y },
  }));
};

const lockIcon = (rect: Rect, numberBottom: number): IconSpec => {
  const { above, below } = LOCK_REACH;
  const top = numberBottom + LOCK_GAP.number;
  const scale = Math.min(1, (rect.y + rect.height - LOCK_GAP.bottom - top) / (above + below));
  const centre = Math.max(rect.y + rect.height * CELL.stars, top + above * scale);
  return { kind: 'lock', at: { x: rect.x + rect.width / 2, y: centre }, scale };
};

// a reward that is not earned yet; a trophy for three stars gets a small star beside the gift
const giftIcons = (level: LevelDef | undefined, rect: Rect, progress: Progress): IconSpec[] => {
  const { reward } = level ?? {};
  if (!reward || progress.rewards.includes(rewardKey(reward))) return [];
  const size = giftSize(rect.height);
  const radius = size * GIFT.star;
  const { side, above, lidAbove } = giftExtent(size);
  const star = starExtent(radius);
  const clear = FRAME.flat.line / 2 + MARK_GAP;
  // the gift and the star share a line, with or without the star, so every gift hangs at the same height
  const y = rect.y + clear + Math.max(above, star.above);
  // near the top the frame curves in, so the square corner of the lid has to stand further from the side
  const curve = UI.radius - clear;
  const sunk = Math.max(0, UI.radius - (y - lidAbove - rect.y));
  const right = UI.radius - Math.sqrt(curve ** 2 - sunk ** 2);
  const at = { x: rect.x + rect.width - right - side, y };
  const gift: IconSpec = { kind: 'gift', at, size };
  if (reward.when !== 'threeStars') return [gift];
  const x = at.x - side - GIFT.gap - star.side;
  return [{ kind: 'star', filled: true, radius, at: { x, y: at.y } }, gift];
};

const levelCell = (
  world: WorldDef,
  index: number,
  rect: Rect,
  progress: Progress,
  worlds: readonly WorldDef[],
): MenuItem => {
  const middle = rect.x + rect.width / 2;
  const at = (fraction: number): Point => ({ x: middle, y: rect.y + rect.height * fraction });
  const unlocked = isLevelUnlocked(worlds, world.id, index, progress);
  const stars = levelStars(progress, world.levels[index]?.id ?? '');
  const next = unlocked && stars === 0;
  const colour = !unlocked ? PALETTE.muted : next ? PALETTE.goIcon : PALETTE.ink;
  const digit = Math.round(Math.min(CELL.digit, rect.height * CELL.digitShare));
  const event: MenuEvent = { type: 'level', index };
  return cardItem({
    id: `level:${String(index)}`,
    rect,
    state: !unlocked ? 'locked' : next ? 'selected' : 'available',
    ...(unlocked && { event }),
    stars,
    texts: [centred(String(index + 1), digit, rect, at(CELL.number), colour)],
    icons: [
      ...(unlocked ? cellStars(rect, stars) : [lockIcon(rect, at(CELL.number).y + digit / 2)]),
      ...giftIcons(world.levels[index], rect, progress),
    ],
  });
};

const levelSelectView = (
  worlds: readonly WorldDef[],
  worldId: string,
  progress: Progress,
  screen: Size,
  safe: Insets,
): MenuLayer => {
  const world = worlds.find((w) => w.id === worldId);
  if (!world || !isWorldUnlocked(worlds, worldId, progress)) return EMPTY;
  const layout = levelSelectLayout(screen, safe, world.levels.length);
  const head = screenHeader(
    layout.header,
    STRINGS.worldName(world),
    STRINGS.starCount(totalStars(progress, [world]), maxStars(world)),
  );
  const cells = layout.slots.map((rect, i) => levelCell(world, i, rect, progress, worlds));
  return { ...head, items: [...head.items, ...cells] };
};

const sceneryOf = (state: MenuState, worlds: readonly WorldDef[]): MenuView['scenery'] => {
  const world = state.screen === 'levelSelect' ? worlds.find((w) => w.id === state.worldId) : worlds[0];
  return world && { theme: world.theme, showcase: state.screen === 'home' };
};

export const menuView = (
  state: MenuState,
  worlds: readonly WorldDef[],
  progress: Progress,
  screen: Size,
  safe: Insets,
  teaser = false,
  version = '',
): MenuView => {
  const scenery = sceneryOf(state, worlds);
  const view = (base: MenuLayer): MenuView => ({ base, ...(scenery && { scenery }) });
  switch (state.screen) {
    case 'home':
      return view(homeView(screen, safe));
    case 'worldMap':
      return view(worldMapView(worlds, progress, screen, safe, teaser, state.page));
    case 'levelSelect':
      return view(levelSelectView(worlds, state.worldId, progress, screen, safe));
    case 'level':
      return { base: EMPTY };
    case 'settings':
      return {
        ...view(settingsView(screen, safe, version, hasProgressToReset(progress))),
        ...(state.confirmingReset && { dialog: resetDialog(screen, safe, totalStars(progress, worlds)) }),
      };
    case 'gate':
      return {
        ...view(settingsView(screen, safe, version, hasProgressToReset(progress))),
        dialog: gateDialog(screen, safe, state.digits),
      };
    case 'adults':
      return view(adultsView(screen, safe));
    case 'keys':
      return view(keysView(state, progress, worlds, screen, safe));
    case 'look': {
      const dialog = state.unlocking && unlockDialog(state.unlocking, screen, safe, progress, worlds);
      return { ...view(lookView(state.tab, screen, safe, progress, worlds)), ...(dialog && { dialog }) };
    }
    case 'about':
      return view(aboutView(screen, safe, version));
    case 'privacy':
    case 'licences': {
      const { layer, page } = pageView(screen, safe, state.screen);
      return { ...view(layer), page };
    }
  }
};

export const layerTexts = (layer: MenuLayer, pressedId?: string): readonly TextSpec[] => [
  ...layer.texts,
  ...layer.items.flatMap((item) =>
    item.id === pressedId && item.event !== undefined
      ? item.texts.map((spec) => ({ ...spec, at: { x: spec.at.x, y: spec.at.y + UI.press.shift } }))
      : item.texts,
  ),
];

export const layerIcons = (layer: MenuLayer): readonly IconSpec[] => [
  ...layer.icons,
  ...layer.items.flatMap((item) => item.icons),
];

/** The layer that takes the taps: an open dialog, otherwise the screen itself. */
export const activeLayer = (view: MenuView): MenuLayer => view.dialog ?? view.base;

// a later item is drawn over an earlier one, so the last match is the one the player sees
export const hitItem = (view: MenuView, { x, y }: Point): MenuItem | undefined =>
  activeLayer(view).items.findLast(
    ({ rect }) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height,
  );

export const tapEvent = (view: MenuView, at: Point): MenuEvent | undefined => hitItem(view, at)?.event;
