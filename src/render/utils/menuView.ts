import { isLevelUnlocked, isWorldUnlocked, levelStars, maxStars, missingStars, totalStars } from '../../core';
import type { Point, Progress, WorldDef } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { STRINGS } from '../strings';
import { PALETTE, TEXT_SIZE, UI } from '../theme';
import { cardItem } from '../ui/card';
import { buttonItem, centre, centred, withinCentre } from '../ui/items';
import { screenHeader } from '../ui/screen';
import type { IconSpec, MenuItem, MenuLayer, MenuView, TextSpec } from '../ui/types';
import { homeLayout, levelSelectLayout, settingsLayout, worldMapLayout, type Rect } from './layout';
import type { MenuEvent, MenuState } from './menuFlow';
import type { Size } from './view';

const STAR_SPACING = 32;
const COUNT_STAR_OFFSET = 30;
const COUNT_TEXT_OFFSET = 10;
const BAR_HEIGHT = 12;
const BAR_INSET = 16;
// smaller than label so the longest English world name fits three cards across a 568 dp screen
const CARD_NAME_SIZE = 15;
const CARD_ROWS = { name: 0.25, icon: 0.5, count: 0.68 } as const;
const CELL_ROWS = { number: 0.3, stars: 0.7 } as const;

const EMPTY: MenuLayer = { items: [], texts: [], icons: [] };

const homeView = (screen: Size, safe: Insets): MenuLayer => {
  const { title, play, settings } = homeLayout(screen, safe);
  return {
    items: [
      buttonItem('play', play, { type: 'play' }, [withinCentre(STRINGS.play, TEXT_SIZE.body, play)]),
      buttonItem('settings', settings, { type: 'settings' }, [], [{ kind: 'gear', at: centre(settings) }]),
    ],
    texts: [withinCentre(STRINGS.title, TEXT_SIZE.score, title)],
    icons: [],
  };
};

const settingsView = (screen: Size, safe: Insets): MenuLayer => {
  const { card, title, body, ok } = settingsLayout(screen, safe);
  return {
    card,
    items: [buttonItem('close', ok, { type: 'closeSettings' }, [withinCentre(STRINGS.ok, TEXT_SIZE.body, ok)])],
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
    return cardItem({
      ...base,
      state: 'locked',
      missing,
      bar: { rect: bar, fraction: (need - missing) / need },
      texts: [
        centred(STRINGS.worldName(world), CARD_NAME_SIZE, rect, at(CARD_ROWS.name), PALETTE.muted, 2),
        count.text,
      ],
      icons: [{ kind: 'lock', at: at(CARD_ROWS.icon) }, count.star],
    });
  }
  const stars = totalStars(progress, [world]);
  const max = maxStars(world);
  const count = countRow(STRINGS.starCount(stars, max), rect, at(CARD_ROWS.count).y, PALETTE.ink);
  return cardItem({
    ...base,
    state: 'available',
    stars,
    bar: { rect: bar, fraction: stars / max },
    texts: [centred(STRINGS.worldName(world), CARD_NAME_SIZE, rect, at(CARD_ROWS.name), PALETTE.ink, 2), count.text],
    icons: [count.star],
  });
};

const worldMapView = (worlds: readonly WorldDef[], progress: Progress, screen: Size, safe: Insets): MenuLayer => {
  const layout = worldMapLayout(screen, safe, worlds.length + 1);
  const head = screenHeader(layout.header, STRINGS.worlds, String(totalStars(progress, worlds)));
  const cards = worlds.flatMap((world, i) => {
    const rect = layout.slots[i];
    return rect ? [worldCard(world, rect, worlds, progress)] : [];
  });
  const soon = layout.slots[worlds.length];
  const teaser: MenuItem[] = soon
    ? [
        cardItem({
          id: 'soon',
          rect: soon,
          state: 'soon',
          texts: [centred(STRINGS.soon, TEXT_SIZE.label, soon, centre(soon), PALETTE.muted, 2)],
          icons: [],
        }),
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
  return cardItem({
    id: `level:${String(index)}`,
    rect,
    state: unlocked ? 'available' : 'locked',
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

export const hitItem = (view: MenuView, { x, y }: Point): MenuItem | undefined =>
  (view.overlay ?? view.base).items.find(
    ({ rect }) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height,
  );

export const tapEvent = (view: MenuView, at: Point): MenuEvent | undefined => hitItem(view, at)?.event;
