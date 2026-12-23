import { isLevelUnlocked, isWorldUnlocked, levelStars, maxStars, missingStars, totalStars } from '../../core';
import type { Point, Progress, WorldDef } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { STRINGS } from '../strings';
import { PALETTE, TEXT_SIZE } from '../theme';
import { homeLayout, levelSelectLayout, settingsLayout, worldMapLayout, type HeaderLayout, type Rect } from './layout';
import type { MenuEvent, MenuState } from './menuFlow';
import type { Size } from './view';

export const TEXT_INSET = 12;
const HEADER_ICON_WIDTH = 40;
const STAR_SPACING = 32;
const COUNT_STAR_OFFSET = 30;
const COUNT_TEXT_OFFSET = 10;
const BAR_HEIGHT = 12;
const BAR_INSET = 16;
// smaller than label so the longest English world name fits three cards across a 568 dp screen
const CARD_NAME_SIZE = 16;
const CARD_ROWS = { name: 0.25, icon: 0.5, count: 0.68 } as const;
const CELL_ROWS = { number: 0.3, stars: 0.7 } as const;

export interface TextSpec {
  readonly text: string;
  readonly size: number;
  readonly colour: number;
  readonly at: Point;
  readonly originX: 0 | 0.5 | 1;
  // the area the text has to stay inside with room to spare
  readonly box: Rect;
  readonly maxLines: number;
  readonly wrapWidth?: number;
}

export type IconSpec =
  | { readonly kind: 'star'; readonly at: Point; readonly filled: boolean }
  | { readonly kind: 'lock' | 'gear' | 'back'; readonly at: Point };

export type ItemLook = 'button' | 'card' | 'locked' | 'soon';

export interface MenuItem {
  readonly id: string;
  readonly rect: Rect;
  readonly look: ItemLook;
  readonly event?: MenuEvent;
  readonly stars?: number;
  readonly missing?: number;
  // share of the stars collected, drawn as a bar along the bottom of a world card
  readonly bar?: { readonly rect: Rect; readonly fraction: number };
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
}

export interface MenuLayer {
  readonly card?: Rect;
  readonly items: readonly MenuItem[];
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
}

export interface MenuView {
  readonly base: MenuLayer;
  readonly overlay?: MenuLayer;
}

const EMPTY: MenuLayer = { items: [], texts: [], icons: [] };

const centre = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });

const centred = (
  text: string,
  size: number,
  box: Rect,
  at: Point,
  colour: number = PALETTE.ink,
  maxLines = 1,
): TextSpec => ({
  text,
  size,
  colour,
  at,
  originX: 0.5,
  box,
  maxLines,
  wrapWidth: box.width - 2 * TEXT_INSET,
});

const withinCentre = (text: string, size: number, box: Rect, colour?: number): TextSpec =>
  centred(text, size, box, centre(box), colour);

const button = (id: string, rect: Rect, event: MenuEvent, texts: TextSpec[], icons: IconSpec[] = []): MenuItem => ({
  id,
  rect,
  look: 'button',
  event,
  texts,
  icons,
});

const header = (layout: HeaderLayout, title: string, stars: string): MenuLayer => {
  const { total, back } = layout;
  const box = { ...total, x: total.x + HEADER_ICON_WIDTH, width: total.width - HEADER_ICON_WIDTH };
  return {
    items: [button('back', back, { type: 'back' }, [], [{ kind: 'back', at: centre(back) }])],
    texts: [
      withinCentre(title, TEXT_SIZE.body, layout.title),
      {
        text: stars,
        size: TEXT_SIZE.label,
        colour: PALETTE.ink,
        at: { x: box.x + box.width - TEXT_INSET, y: box.y + box.height / 2 },
        originX: 1,
        box,
        maxLines: 1,
      },
    ],
    icons: [{ kind: 'star', filled: true, at: { x: total.x + HEADER_ICON_WIDTH / 2, y: total.y + total.height / 2 } }],
  };
};

const homeView = (screen: Size, safe: Insets): MenuLayer => {
  const { title, play, settings } = homeLayout(screen, safe);
  return {
    items: [
      button('play', play, { type: 'play' }, [withinCentre(STRINGS.play, TEXT_SIZE.body, play)]),
      button('settings', settings, { type: 'settings' }, [], [{ kind: 'gear', at: centre(settings) }]),
    ],
    texts: [withinCentre(STRINGS.title, TEXT_SIZE.score, title)],
    icons: [],
  };
};

const settingsView = (screen: Size, safe: Insets): MenuLayer => {
  const { card, title, body, ok } = settingsLayout(screen, safe);
  return {
    card,
    items: [button('close', ok, { type: 'closeSettings' }, [withinCentre(STRINGS.ok, TEXT_SIZE.body, ok)])],
    texts: [withinCentre(STRINGS.settings, TEXT_SIZE.body, title), withinCentre(STRINGS.soon, TEXT_SIZE.label, body)],
    icons: [],
  };
};

const countRow = (text: string, rect: Rect, y: number, colour: number): { text: TextSpec; star: IconSpec } => {
  const middle = rect.x + rect.width / 2;
  return {
    text: { ...centred(text, TEXT_SIZE.label, rect, { x: middle - COUNT_TEXT_OFFSET, y }, colour), originX: 0 },
    star: { kind: 'star', filled: true, at: { x: middle - COUNT_STAR_OFFSET, y } },
  };
};

const worldCard = (world: WorldDef, rect: Rect, worlds: readonly WorldDef[], progress: Progress): MenuItem => {
  const middle = rect.x + rect.width / 2;
  const at = (row: number): Point => ({ x: middle, y: rect.y + rect.height * row });
  const bar = {
    x: rect.x + BAR_INSET,
    y: rect.y + rect.height - BAR_INSET - BAR_HEIGHT,
    width: rect.width - 2 * BAR_INSET,
    height: BAR_HEIGHT,
  };
  const missing = missingStars(worlds, world.id, progress);
  const base = { id: `world:${world.id}`, rect, event: { type: 'world', worldId: world.id } } as const;
  if (missing > 0) {
    const need = world.unlock.minStars;
    const count = countRow(STRINGS.starCount(need - missing, need), rect, at(CARD_ROWS.count).y, PALETTE.muted);
    return {
      ...base,
      look: 'locked',
      missing,
      bar: { rect: bar, fraction: (need - missing) / need },
      texts: [
        centred(STRINGS.worldName(world), CARD_NAME_SIZE, rect, at(CARD_ROWS.name), PALETTE.muted, 2),
        count.text,
      ],
      icons: [{ kind: 'lock', at: at(CARD_ROWS.icon) }, count.star],
    };
  }
  const stars = totalStars(progress, [world]);
  const max = maxStars(world);
  const count = countRow(STRINGS.starCount(stars, max), rect, at(CARD_ROWS.count).y, PALETTE.ink);
  return {
    ...base,
    look: 'card',
    stars,
    bar: { rect: bar, fraction: stars / max },
    texts: [centred(STRINGS.worldName(world), CARD_NAME_SIZE, rect, at(CARD_ROWS.name), PALETTE.ink, 2), count.text],
    icons: [count.star],
  };
};

const worldMapView = (worlds: readonly WorldDef[], progress: Progress, screen: Size, safe: Insets): MenuLayer => {
  const layout = worldMapLayout(screen, safe, worlds.length + 1);
  const head = header(layout.header, STRINGS.worlds, String(totalStars(progress, worlds)));
  const cards = worlds.flatMap((world, i) => {
    const rect = layout.slots[i];
    return rect ? [worldCard(world, rect, worlds, progress)] : [];
  });
  const soon = layout.slots[worlds.length];
  const teaser: MenuItem[] = soon
    ? [
        {
          id: 'soon',
          rect: soon,
          look: 'soon',
          texts: [centred(STRINGS.soon, TEXT_SIZE.label, soon, centre(soon), PALETTE.muted, 2)],
          icons: [],
        },
      ]
    : [];
  return { ...head, items: [...head.items, ...cards, ...teaser] };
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
  const colour = unlocked ? PALETTE.ink : PALETTE.muted;
  const stars = levelStars(progress, world.levels[index]?.id ?? '');
  return {
    id: `level:${String(index)}`,
    rect,
    look: unlocked ? 'card' : 'locked',
    event: { type: 'level', index },
    stars,
    texts: [centred(String(index + 1), TEXT_SIZE.body, rect, at(CELL_ROWS.number), colour)],
    icons: unlocked
      ? [-1, 0, 1].map((i) => ({
          kind: 'star' as const,
          filled: i < stars - 1,
          at: { x: middle + i * STAR_SPACING, y: rect.y + rect.height * CELL_ROWS.stars },
        }))
      : [{ kind: 'lock', at: at(CELL_ROWS.stars) }],
  };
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
  const head = header(
    layout.header,
    STRINGS.worldName(world),
    STRINGS.starCount(totalStars(progress, [world]), maxStars(world)),
  );
  const cells = layout.slots.map((rect, i) => levelCell(world, i, rect, progress, worlds));
  return { ...head, items: [...head.items, ...cells] };
};

export const menuView = (
  state: MenuState,
  worlds: readonly WorldDef[],
  progress: Progress,
  screen: Size,
  safe: Insets,
): MenuView => {
  switch (state.screen) {
    case 'home':
      return { base: homeView(screen, safe), ...(state.settingsOpen && { overlay: settingsView(screen, safe) }) };
    case 'worldMap':
      return { base: worldMapView(worlds, progress, screen, safe) };
    case 'levelSelect':
      return { base: levelSelectView(worlds, state.worldId, progress, screen, safe) };
    case 'level':
      return { base: EMPTY };
  }
};

export const layerTexts = (layer: MenuLayer): readonly TextSpec[] => [
  ...layer.texts,
  ...layer.items.flatMap((item) => item.texts),
];

export const layerIcons = (layer: MenuLayer): readonly IconSpec[] => [
  ...layer.icons,
  ...layer.items.flatMap((item) => item.icons),
];

export const tapEvent = (view: MenuView, { x, y }: Point): MenuEvent | undefined =>
  (view.overlay ?? view.base).items.find(
    ({ rect }) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height,
  )?.event;
