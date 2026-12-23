import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../locale';
import { freshProgress, type Progress, type WorldDef } from '../../core';
import { STRINGS } from '../strings';
import { TEST_WORLD } from '../testFixtures';
import { HOME } from './menuFlow';
import type { MenuItem } from '../ui/types';
import { hitItem, layerTexts, menuView, tapEvent } from './menuView';

const screen = { width: 640, height: 360 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const world2: WorldDef = {
  ...TEST_WORLD,
  id: 'w2',
  order: 2,
  name: 'Drugi',
  levels: TEST_WORLD.levels.map((level) => ({ ...level, id: `w2-${level.id}` })),
  unlock: { minStars: 5 },
};
const worlds = [TEST_WORLD, world2];
const progressOf = (stars: Record<string, 0 | 1 | 2 | 3>): Progress => ({
  ...freshProgress(),
  levels: Object.fromEntries(Object.entries(stars).map(([id, s]) => [id, { stars: s, bestScore: 0, attempts: 1 }])),
});

const items = (state: Parameters<typeof menuView>[0], progress = freshProgress(), list = worlds): MenuItem[] => [
  ...menuView(state, list, progress, screen, safe).base.items,
];
const byId = (list: readonly MenuItem[], id: string): MenuItem => {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`no ${id} item`);
  return found;
};

afterEach(() => {
  setLocale('pl');
});

describe('home view', () => {
  it('has a Play button and a gear and no settings panel', () => {
    const view = menuView(HOME, worlds, freshProgress(), screen, safe);
    expect(view.base.items.map((i) => i.id)).toEqual(['play', 'settings']);
    expect(byId(view.base.items, 'play').texts[0]?.text).toBe(STRINGS.play);
    expect(view.overlay).toBeUndefined();
  });

  it('opens a placeholder panel with a single button that closes it', () => {
    const view = menuView({ screen: 'home', settingsOpen: true }, worlds, freshProgress(), screen, safe);
    expect(view.overlay?.items.map((i) => i.id)).toEqual(['close']);
    expect(layerTexts(view.overlay ?? view.base).map((t) => t.text)).toEqual([
      STRINGS.settings,
      STRINGS.soon,
      STRINGS.ok,
    ]);
    const close = byId(view.overlay?.items ?? [], 'close');
    expect(tapEvent(view, { x: close.rect.x + 1, y: close.rect.y + 1 })).toEqual({ type: 'closeSettings' });
  });

  it('does not forward taps to the buttons under the panel', () => {
    const view = menuView({ screen: 'home', settingsOpen: true }, worlds, freshProgress(), screen, safe);
    const gear = byId(menuView(HOME, worlds, freshProgress(), screen, safe).base.items, 'settings');
    expect(tapEvent(view, { x: gear.rect.x + 1, y: gear.rect.y + 1 })).toBeUndefined();
  });
});

describe('hit test', () => {
  it('finds the item under the point, the panel in front first, and nothing outside any item', () => {
    const view = menuView({ screen: 'home', settingsOpen: true }, worlds, freshProgress(), screen, safe);
    const close = byId(view.overlay?.items ?? [], 'close');
    expect(hitItem(view, { x: close.rect.x + 1, y: close.rect.y + 1 })?.id).toBe('close');
    expect(hitItem(view, { x: close.rect.x + close.rect.width, y: close.rect.y })).toBeUndefined();
    expect(hitItem(view, { x: -1, y: -1 })).toBeUndefined();
  });
});

describe('world map view', () => {
  it('lists the worlds in order, then one greyed soon card without an event', () => {
    const list = items({ screen: 'worldMap' });
    expect(list.map((i) => i.id)).toEqual(['back', 'world:tw', 'world:w2', 'soon']);
    const soon = byId(list, 'soon');
    expect(soon.event).toBeUndefined();
    expect(soon.look).toBe('soon');
    expect(soon.texts.map((t) => t.text)).toEqual([STRINGS.soon]);
    expect(soon.icons).toEqual([]);
  });

  it('shows the missing stars on a locked world, counting every earlier world', () => {
    const locked = byId(items({ screen: 'worldMap' }, progressOf({ t1: 2, t2: 1 })), 'world:w2');
    expect(locked.look).toBe('locked');
    expect(locked.missing).toBe(2);
    expect(locked.texts.map((t) => t.text)).toContain(STRINGS.starCount(3, 5));
    expect(locked.bar?.fraction).toBeCloseTo(0.6);
    expect(locked.icons.map((i) => i.kind)).toEqual(['lock', 'star']);
    const star = locked.icons.find((i) => i.kind === 'star')?.at;
    const count = locked.texts.find((t) => t.text === STRINGS.starCount(3, 5));
    expect(star?.y).toBe(count?.at.y);
    expect(star?.x).toBeLessThan(count?.at.x ?? 0);
  });

  it('shows the collected stars of an unlocked world and opens it on tap', () => {
    const card = byId(items({ screen: 'worldMap' }, progressOf({ t1: 3, t2: 2 })), 'world:tw');
    expect(card.look).toBe('card');
    expect(card.stars).toBe(5);
    expect(card.texts.map((t) => t.text)).toContain(STRINGS.starCount(5, 9));
    expect(card.event).toEqual({ type: 'world', worldId: 'tw' });
    expect(card.bar?.fraction).toBeCloseTo(5 / 9);
  });

  it('unlocks the next world once the threshold is reached', () => {
    expect(byId(items({ screen: 'worldMap' }, progressOf({ t1: 3, t2: 2 })), 'world:w2').look).toBe('card');
  });

  it('shows the stars of all worlds as one number in the header', () => {
    const view = menuView({ screen: 'worldMap' }, worlds, progressOf({ t1: 3 }), screen, safe);
    expect(layerTexts(view.base).map((t) => t.text)).toContain('3');
  });

  it('moves the texts of the pressed item down 4 dp and no other text', () => {
    const { base } = menuView({ screen: 'worldMap' }, worlds, freshProgress(), screen, safe);
    const target = base.items.find((item) => item.event !== undefined && item.texts.length > 0);
    if (!target) throw new Error('no tappable item with text');
    const plain = layerTexts(base);
    const pushed = layerTexts(base, target.id);
    const moved = pushed.flatMap((spec, i) =>
      (plain[i]?.at.y ?? 0) !== spec.at.y ? [spec.at.y - (plain[i]?.at.y ?? 0)] : [],
    );
    expect(moved).toEqual(target.texts.map(() => 4));
    expect(target.rect).toEqual(hitItem({ base }, { x: target.rect.x + 1, y: target.rect.y + 1 })?.rect);
  });

  it('shows only the soon card when no world exists yet', () => {
    expect(items({ screen: 'worldMap' }, freshProgress(), []).map((i) => i.id)).toEqual(['back', 'soon']);
  });
});

describe('level select view', () => {
  const select = { screen: 'levelSelect', worldId: 'tw' } as const;

  it('shows a cell per level with its number and stars, no name', () => {
    const list = items(select, progressOf({ t1: 2 }));
    const cell = byId(list, 'level:0');
    expect(cell.texts.map((t) => t.text)).toEqual(['1']);
    expect(cell.stars).toBe(2);
    expect(cell.icons.map((i) => (i.kind === 'star' ? i.filled : i.kind))).toEqual([true, true, false]);
  });

  it('locks a level until the one before has a star', () => {
    const fresh = byId(items(select), 'level:1');
    expect(fresh.look).toBe('locked');
    expect(fresh.icons.map((i) => i.kind)).toEqual(['lock']);
    expect(byId(items(select, progressOf({ t1: 1 })), 'level:1').look).toBe('card');
  });

  it('names the world and its star count in the header', () => {
    const view = menuView(select, worlds, progressOf({ t1: 1 }), screen, safe);
    const texts = layerTexts(view.base).map((t) => t.text);
    expect(texts).toContain(TEST_WORLD.name);
    expect(texts).toContain(STRINGS.starCount(1, 9));
  });

  it('starts a level on tap only through its event, which the flow checks', () => {
    const cell = byId(items(select), 'level:0');
    const view = menuView(select, worlds, freshProgress(), screen, safe);
    expect(tapEvent(view, { x: cell.rect.x + 2, y: cell.rect.y + 2 })).toEqual({ type: 'level', index: 0 });
  });

  it('shows nothing for a world that is still locked', () => {
    expect(items({ screen: 'levelSelect', worldId: 'w2' })).toEqual([]);
  });
});

describe('English menu', () => {
  it('words the home screen, the world map and the level header in English', () => {
    setLocale('en');
    const texts = (state: Parameters<typeof menuView>[0]): string[] =>
      layerTexts(menuView(state, worlds, freshProgress(), screen, safe).base).map((t) => t.text);
    expect(texts(HOME)).toEqual(expect.arrayContaining(['Play']));
    expect(texts({ screen: 'worldMap' })).toEqual(expect.arrayContaining(['Worlds']));
    expect(texts({ screen: 'levelSelect', worldId: 'tw' })).toContain(TEST_WORLD.name);
    expect(texts({ screen: 'worldMap' })).toContain('Park');
  });
});
