import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, resolveLook, type Progress } from '../../core';
import { CATALOGUE, HAIR_COLOURS } from '../../content/skins';
import { setLocale } from '../locale';
import { thumbnailPlacement } from '../paintLook';
import { lookPictures } from '../riderArt';
import { UI } from '../theme';
import { centre, starExtent } from '../ui/items';
import type { MenuItem, MenuView } from '../ui/types';
import { MIN_TARGET, type Rect } from './layout';
import { LOOK_TABS, type LookTab } from './lookLayout';
import { HOME, reduceMenu, type MenuState } from './menuFlow';
import { activeLayer, layerTexts, menuView, tapEvent } from './menuView';
import type { Size } from './view';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  { name: '568x320 notched', size: { width: 568, height: 320 }, safe: { top: 0, right: 59, bottom: 21, left: 59 } },
  { name: '640x360', size: { width: 640, height: 360 }, safe: none },
  { name: '640x360 notched', size: { width: 640, height: 360 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
  { name: '844x390', size: { width: 844, height: 390 }, safe: none },
  { name: '844x390 notched', size: { width: 844, height: 390 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
] as const;
const LOOK_STATE = (tab: LookTab): MenuState => ({ screen: 'look', tab, page: 0 });

const earned = (...ids: string[]): Progress => ({ ...freshProgress(), rewards: ids.map((id) => `skin:${id}`) });
const wearing = (progress: Progress, look: Record<string, string>): Progress => ({ ...progress, look });

const viewOf = (
  tab: LookTab,
  progress: Progress = freshProgress(),
  { size, safe }: { readonly size: Size; readonly safe: typeof none } = SCREENS[1],
): MenuView => menuView(LOOK_STATE(tab), WORLDS, progress, size, safe, undefined, '1.1.0');

const find = (view: MenuView, id: string): MenuItem => {
  const item = view.base.items.find((i) => i.id === id);
  if (!item) throw new Error(`no ${id}`);
  return item;
};

const texts = (view: MenuView): string[] => layerTexts(activeLayer(view)).map(({ text }) => text);

afterEach(() => {
  setLocale('pl');
});

describe('look screen contents', () => {
  it('leads from home and back, and has the title, three tabs and no key counter', () => {
    expect(reduceMenu(HOME, { type: 'look' }, WORLDS, freshProgress())).toEqual(LOOK_STATE('head'));
    expect(reduceMenu(LOOK_STATE('hair'), { type: 'back' }, WORLDS, freshProgress())).toEqual(HOME);
    const view = viewOf('head');
    expect(view.base.items.map((i) => i.id).filter((id) => id.startsWith('tab:'))).toEqual([
      'tab:head',
      'tab:top',
      'tab:hair',
    ]);
    expect(view.base.items.some((i) => i.id === 'total')).toBe(false);
    expect(texts(view)).toContain('Wygląd');
    expect(texts(view).slice(0, 4)).toEqual(['Wygląd', 'Głowa', 'Góra', 'Włosy']);
  });

  it('shows the worn thing, the owned things and the locked ones in different states', () => {
    const view = viewOf('head', earned('cap'));
    expect(find(view, 'skin:helmet').look).toBe('worn');
    expect(find(view, 'skin:none').look).toBe('card');
    expect(find(view, 'skin:cap').look).toBe('card');
    expect(find(view, 'skin:crown').look).toBe('locked');
    expect(find(view, 'skin:explorer-hat').look).toBe('locked');
  });

  it('puts on an owned thing with a tap, opens the key window for a locked one and does nothing for the worn', () => {
    const view = viewOf('head', earned('cap'));
    expect(find(view, 'skin:cap').event).toEqual({ type: 'wear', id: 'cap' });
    expect(find(view, 'skin:none').event).toEqual({ type: 'wear', id: 'none' });
    expect(find(view, 'skin:helmet').event).toBeUndefined();
    const locked = find(view, 'skin:crown');
    expect(locked.event).toEqual({ type: 'locked', id: 'crown' });
    expect(tapEvent(view, centre(locked.rect))).toEqual({ type: 'locked', id: 'crown' });
  });

  it('names where a locked thing comes from and marks a trophy with three stars', () => {
    const view = viewOf('head');
    const crown = find(view, 'skin:crown');
    expect(crown.texts.map((t) => t.text)).toEqual(['Plac zabaw 10']);
    expect(crown.icons.filter((i) => i.kind === 'star')).toHaveLength(3);
    expect(crown.icons.some((i) => i.kind === 'lock')).toBe(true);
    const hat = find(view, 'skin:explorer-hat');
    expect(hat.texts.map((t) => t.text)).toEqual(['Park 8']);
    expect(hat.icons.filter((i) => i.kind === 'star')).toHaveLength(0);
  });

  it('names a thing in the language of the game', () => {
    setLocale('en');
    const view = viewOf('top', earned('hoodie'));
    expect(texts(view)).toEqual(expect.arrayContaining(['Head', 'Top', 'Hair', 'Look', 'T-Shirt']));
    expect(find(view, 'skin:explorer-jacket').texts.map((t) => t.text)).toEqual(['Park 10']);
  });

  it('shows the winter things now that a world gives them', () => {
    const ids = (tab: LookTab): string[] =>
      viewOf(tab)
        .base.items.filter((i) => i.id.startsWith('skin:'))
        .map((i) => i.id);
    expect(ids('head')).toContain('skin:pompom-hat');
    expect(ids('top')).toContain('skin:ski-jacket');
    expect(find(viewOf('head'), 'skin:pompom-hat').texts.map((t) => t.text)).toEqual(['Zima 3']);
  });

  it('has no prices, keys or prompts to buy anything while there are no keys', () => {
    for (const tab of LOOK_TABS) {
      const view = viewOf(tab);
      expect(view.base.items.flatMap((i) => i.icons).every((i) => i.kind !== 'chevron')).toBe(true);
      for (const text of texts(view)) expect(text).not.toMatch(/klucz|key|zł|\$|€|kup|buy|\d+\s*pkt/i);
    }
  });

  it('shows the preview in the resolved look, so a lost item shows as the default', () => {
    const lost = wearing(earned(), { head: 'crown', top: 'hoodie', hair: 'emo', hairColor: 'red' });
    const preview = find(viewOf('head', lost), 'preview').picture;
    expect(preview?.kind).toBe('scene');
    expect(preview?.look).toEqual(resolveLook(lost, CATALOGUE, WORLDS));
    expect(preview?.look).toEqual({ head: 'helmet', top: 'tshirt', hair: 'short', hairColor: 'red' });
  });

  it('shows each card with its own item on the rest of the look, and locked ones muted', () => {
    const view = viewOf('hair', wearing(earned('cap'), { head: 'cap', hairColor: 'blond' }));
    const long = find(view, 'skin:long').picture;
    expect(long).toMatchObject({
      kind: 'hair',
      muted: false,
      look: { head: 'none', hair: 'long', hairColor: 'blond' },
    });
    expect(find(view, 'skin:ponytail').picture?.muted).toBe(true);
    const head = find(viewOf('head', earned('cap')), 'skin:crown').picture;
    expect(head).toMatchObject({ kind: 'head', muted: true, look: { head: 'crown' } });
  });
});

describe('hair colours', () => {
  const swatches = (view: MenuView): MenuItem[] => view.base.items.filter((i) => i.id.startsWith('colour:'));

  it('offers every colour on the hair tab only', () => {
    expect(swatches(viewOf('hair')).map((i) => i.id)).toEqual(HAIR_COLOURS.map((c) => `colour:${c.id}`));
    expect(swatches(viewOf('head'))).toHaveLength(0);
    expect(swatches(viewOf('top'))).toHaveLength(0);
  });

  it('chooses a colour with a tap and marks the one in use', () => {
    const view = viewOf('hair', wearing(freshProgress(), { hairColor: 'red' }));
    expect(find(view, 'colour:blond').event).toEqual({ type: 'wearColour', colour: 'blond' });
    const marked = swatches(view).filter((i) => i.icons.some((icon) => icon.kind === 'swatch' && icon.chosen));
    expect(marked.map((i) => i.id)).toEqual(['colour:red']);
  });

  it('turns the colours off while the rider is bald', () => {
    const view = viewOf('hair', wearing(earned('bald'), { hair: 'bald' }));
    expect(find(view, 'skin:bald').look).toBe('worn');
    for (const swatch of swatches(view)) {
      expect(swatch.event, swatch.id).toBeUndefined();
      expect(swatch.icons.every((i) => i.kind === 'swatch' && i.faded && !i.chosen)).toBe(true);
    }
  });

  it('takes the colours back after another hairstyle is chosen', () => {
    const view = viewOf('hair', wearing(earned('bald'), { hair: 'long' }));
    expect(swatches(view).every((i) => i.event !== undefined)).toBe(true);
  });

  it('does not offer the colour of a bald rider whose bald item is lost', () => {
    const view = viewOf('hair', wearing(freshProgress(), { hair: 'bald' }));
    expect(find(view, 'skin:short').look).toBe('worn');
    expect(swatches(view).every((i) => i.event !== undefined)).toBe(true);
  });
});

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x - 0.001 &&
  inner.y >= outer.y - 0.001 &&
  inner.x + inner.width <= outer.x + outer.width + 0.001 &&
  inner.y + inner.height <= outer.y + outer.height + 0.001;

const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.width <= b.x + 0.001 ||
  b.x + b.width <= a.x + 0.001 ||
  a.y + a.height <= b.y + 0.001 ||
  b.y + b.height <= a.y + 0.001;

describe.each(SCREENS)('look screen on $name', (screen) => {
  const { size, safe } = screen;
  const free = {
    x: safe.left,
    y: safe.top,
    width: size.width - safe.left - safe.right,
    height: size.height - safe.top - safe.bottom - UI.lip,
  };
  const rich = wearing(earned('cap', 'hoodie', 'ponytail'), { hair: 'ponytail', head: 'cap' });

  it.each(LOOK_TABS)('keeps every item of the %s tab on screen and big enough to tap', (tab) => {
    const view = viewOf(tab, rich, screen);
    for (const { id, rect, event } of view.base.items) {
      expect(inside(rect, free), id).toBe(true);
      if (event) expect(Math.min(rect.width, rect.height), id).toBeGreaterThanOrEqual(MIN_TARGET);
    }
  });

  it.each(LOOK_TABS)('keeps the cards of the %s tab apart, and the preview apart from the panel', (tab) => {
    const view = viewOf(tab, rich, screen);
    const cards = view.base.items.filter((i) => i.id.startsWith('skin:') || i.id === 'colours');
    const faces = cards.map((c) => ({ ...c.rect, height: c.rect.height + UI.lip }));
    faces.forEach((a, i) => {
      faces.slice(i + 1).forEach((b) => {
        expect(apart(a, b)).toBe(true);
      });
    });
    expect(apart(find(view, 'preview').rect, find(view, 'panel').rect)).toBe(true);
    const panel = find(view, 'panel').rect;
    for (const card of cards) expect(inside({ ...card.rect, height: card.rect.height + UI.lip }, panel)).toBe(true);
    for (const tabItem of view.base.items.filter((i) => i.id.startsWith('tab:')))
      expect(inside(tabItem.rect, panel)).toBe(true);
  });

  it('gives the colours their own touch areas that do not hide a hairstyle', () => {
    const view = viewOf('hair', rich, screen);
    const swatches = view.base.items.filter((i) => i.id.startsWith('colour:'));
    for (const swatch of swatches) {
      for (const card of view.base.items.filter((i) => i.id.startsWith('skin:')))
        expect(apart(swatch.rect, card.rect), `${swatch.id} ${card.id}`).toBe(true);
    }
  });

  it('keeps every text box of the card names on its card', () => {
    for (const tab of LOOK_TABS) {
      const view = viewOf(tab, rich, screen);
      for (const card of view.base.items.filter((i) => i.id.startsWith('skin:'))) {
        for (const spec of card.texts) {
          expect(spec.box.x).toBeGreaterThanOrEqual(card.rect.x - 0.001);
          expect(spec.box.x + spec.box.width).toBeLessThanOrEqual(card.rect.x + card.rect.width + 0.001);
          expect(spec.box.y + spec.box.height).toBeLessThanOrEqual(card.rect.y + card.rect.height + UI.lip + 0.001);
          expect(spec.maxLines).toBeLessThanOrEqual(2);
        }
      }
    }
  });
});

describe('home button', () => {
  it('stands 12 dp left of the gear, level with it', () => {
    const view = menuView(HOME, WORLDS, freshProgress(), SCREENS[1].size, none);
    const look = find(view, 'look');
    const gear = find(view, 'settings');
    expect(look.event).toEqual({ type: 'look' });
    expect(gear.rect.x - (look.rect.x + look.rect.width)).toBe(12);
    expect([look.rect.y, look.rect.width, look.rect.height]).toEqual([gear.rect.y, gear.rect.width, gear.rect.height]);
    expect(look.icons.map((i) => i.kind)).toEqual(['shirt']);
  });
});

describe('the pictures on the cards', () => {
  const owned = earned('cap', 'hoodie', 'ponytail', 'crown', 'emo', 'explorer-hat', 'bald', 'explorer-jacket');
  const SIZES = [
    ...SCREENS,
    { name: '892x412', size: { width: 892, height: 412 }, safe: none },
    { name: '412x915 wide', size: { width: 915, height: 412 }, safe: none },
  ] as const;

  const placed = (card: MenuItem): { box: Rect; face: number } => {
    const picture = card.picture;
    if (!picture || picture.kind === 'scene') throw new Error('no thumbnail');
    const art = picture.kind === 'top' ? lookPictures(picture.look).top : lookPictures(picture.look).head;
    const { scale, at } = thumbnailPlacement(picture.kind, art, picture.rect);
    return {
      box: {
        x: picture.rect.x + at.x + art.left * scale,
        y: picture.rect.y + at.y + art.top * scale,
        width: art.width * scale,
        height: art.height * scale,
      },
      face: (240 * scale) / card.rect.height,
    };
  };

  it.each(SIZES)('keep every drawing inside its card and clear of the lock and the stars on $name', (screen) => {
    for (const tab of LOOK_TABS) {
      for (const progress of [freshProgress(), owned])
        for (const card of viewOf(tab, progress, screen).base.items.filter((i) => i.id.startsWith('skin:'))) {
          const { box } = placed(card);
          expect(inside(box, card.rect), card.id).toBe(true);
          for (const icon of card.icons) {
            // the lock at 0.7 and the badge with its outline; a star depends on its radius
            const star = icon.kind === 'star' ? starExtent(icon.radius) : { side: 0, above: 0, below: 0 };
            const reach =
              icon.kind === 'lock'
                ? { w: 8.4, up: 13.3, down: 9.8 }
                : icon.kind === 'worn'
                  ? { w: 11.25, up: 11.25, down: 11.25 }
                  : { w: star.side, up: star.above, down: star.below };
            const mark = {
              x: icon.at.x - reach.w,
              y: icon.at.y - reach.up,
              width: 2 * reach.w,
              height: reach.up + reach.down,
            };
            expect(apart(box, mark), `${card.id} ${icon.kind}`).toBe(true);
          }
        }
    }
  });

  it.each([
    ['844x390', SCREENS[3], 0.5],
    ['892x412', SIZES[5], 0.5],
    ['568x320', SCREENS[0], 0.3],
  ] as const)('show a head about as tall as the mockup on %s', (_name, screen, least) => {
    const cards = viewOf('head', earned('cap'), screen).base.items.filter(
      (i) => i.id === 'skin:helmet' || i.id === 'skin:cap',
    );
    for (const card of cards) expect(placed(card).face, card.id).toBeGreaterThanOrEqual(least);
  });
});

describe('the hair cards on a wide screen', () => {
  it.each([
    ['844x390', SCREENS[3]],
    ['892x412', { name: '892x412', size: { width: 892, height: 412 }, safe: none }],
  ] as const)('give the marks a row and the head the width of the card on %s', (_name, screen) => {
    const view = viewOf('hair', earned('cap', 'ponytail', 'emo', 'bald'), screen);
    const cards = view.base.items.filter((i) => i.id.startsWith('skin:'));
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      const picture = card.picture;
      if (!picture) throw new Error('no picture');
      const art = lookPictures(picture.look).head;
      const { scale } = thumbnailPlacement('hair', art, picture.rect);
      expect(art.width * scale, card.id).toBeGreaterThanOrEqual(0.65 * card.rect.width);
      expect(picture.rect.width, card.id).toBeGreaterThan(card.rect.width - 12);
      for (const icon of card.icons) expect(icon.at.y, `${card.id} ${icon.kind}`).toBeLessThan(picture.rect.y);
    }
  });
});

const funded = (keys: 'keys_1' | 'keys_3' | 'keys_all' = 'keys_1', patch: Partial<Progress> = {}): Progress => ({
  ...freshProgress(),
  packs: [keys],
  ...patch,
});

const dialogOf = (
  id: string,
  progress: Progress,
  { size, safe }: { readonly size: Size; readonly safe: typeof none } = SCREENS[1],
): MenuView =>
  menuView({ screen: 'look', tab: 'head', page: 0, unlocking: id }, WORLDS, progress, size, safe, undefined, '1.1.0');

const dialogItems = (view: MenuView): MenuItem[] => [...(view.dialog?.items ?? [])];
const dialogTexts = (view: MenuView): string[] => (view.dialog ? layerTexts(view.dialog).map((t) => t.text) : []);

describe('key counter', () => {
  const counter = (progress: Progress): MenuItem | undefined =>
    viewOf('head', progress).base.items.find((i) => i.id === 'total');

  it.each(SCREENS)('shows the keys left in the top corner on $name', (screen) => {
    const item = menuView(LOOK_STATE('head'), WORLDS, funded('keys_3'), screen.size, screen.safe).base.items.find(
      (i) => i.id === 'total',
    );
    expect(item?.texts.map((t) => t.text)).toEqual(['3']);
    expect(item?.icons.map((i) => i.kind)).toEqual(['key']);
    expect((item?.rect.x ?? 0) + (item?.rect.width ?? 0)).toBeLessThanOrEqual(screen.size.width - screen.safe.right);
  });

  it.each(SCREENS)('ends flush with the panel and leaves the title pill clear on $name', (screen) => {
    const view = menuView(LOOK_STATE('head'), WORLDS, funded('keys_3'), screen.size, screen.safe).base;
    const item = (id: string): MenuItem | undefined => view.items.find((i) => i.id === id);
    const [total, panel, title] = [item('total')?.rect, item('panel')?.rect, item('title')?.rect];
    expect((total?.x ?? 0) + (total?.width ?? 0)).toBeCloseTo((panel?.x ?? 0) + (panel?.width ?? 0));
    expect((title?.x ?? 0) + (title?.width ?? 0)).toBeLessThan(total?.x ?? 0);
  });

  it('counts down as keys are spent', () => {
    expect(counter(funded('keys_3', { keyUnlocked: ['skin:cap'] }))?.texts.map((t) => t.text)).toEqual(['2']);
  });

  it('is not there without keys, with every key spent or with the pack for everything', () => {
    expect(counter(freshProgress())).toBeUndefined();
    expect(counter(funded('keys_1', { keyUnlocked: ['skin:cap'] }))).toBeUndefined();
    expect(counter({ ...funded('keys_3'), packs: ['keys_3', 'keys_all'] })).toBeUndefined();
  });
});

describe('key window', () => {
  it('offers a key for a thing keys open: level line, key line, Later and Use with the count', () => {
    const view = dialogOf('explorer-hat', funded('keys_3'));
    expect(dialogTexts(view)).toEqual([
      'Kapelusz odkrywcy',
      'Ukończ poziom Park\u00a08',
      'albo użyj klucza',
      'Później',
      'Użyj (masz 3)',
    ]);
    const byId = (id: string): MenuItem | undefined => dialogItems(view).find((i) => i.id === id);
    const [later, use] = [byId('unlock:later'), byId('unlock:use')];
    expect(later?.event).toEqual({ type: 'back' });
    expect(use?.event).toEqual({ type: 'useKey' });
    expect(use?.icons.map((i) => i.kind)).toEqual(['key']);
    expect(view.dialog?.icons.map((i) => i.kind)).toEqual(['star', 'key']);
  });

  it('shows the thing alone in a disc, in colour, on the rest of the look', () => {
    const view = dialogOf('explorer-hat', funded());
    const disc = dialogItems(view).find((i) => i.id === 'unlock:disc');
    expect(disc?.look).toBe('disc');
    expect(disc?.picture).toMatchObject({ kind: 'head', muted: false, look: { head: 'explorer-hat' } });
  });

  it('names only the level, with one OK button, when there is no key', () => {
    const view = dialogOf('explorer-hat', freshProgress());
    expect(dialogTexts(view)).toEqual(['Kapelusz odkrywcy', 'Ukończ poziom Park\u00a08', 'OK']);
    expect(dialogItems(view).map((i) => i.id)).toEqual(['unlock:disc', 'unlock:ok']);
    expect(dialogItems(view).at(-1)?.event).toEqual({ type: 'back' });
    expect(view.dialog?.icons.map((i) => i.kind)).toEqual(['star']);
  });

  it('asks for three stars on a trophy and mentions no key even with keys in hand', () => {
    const view = dialogOf('crown', funded('keys_3'));
    expect(dialogTexts(view)).toEqual(['Korona', 'Zdobądź 3 gwiazdki na poziomie Plac\u00a0zabaw\u00a010', 'OK']);
    expect(dialogItems(view).some((i) => i.event?.type === 'useKey')).toBe(false);
    expect(view.dialog?.icons.map((i) => i.kind)).toEqual(['star']);
  });

  it('gives the owner of the pack for everything only the trophy line and OK', () => {
    const view = dialogOf('crown', { ...freshProgress(), packs: ['keys_all'] });
    expect(dialogTexts(view)).toEqual(['Korona', 'Zdobądź 3 gwiazdki na poziomie Plac\u00a0zabaw\u00a010', 'OK']);
    expect(dialogItems(view).some((i) => i.event?.type === 'useKey')).toBe(false);
  });

  it('has no window for a thing the pack for everything already opened', () => {
    expect(dialogOf('explorer-hat', { ...freshProgress(), packs: ['keys_all'] }).dialog).toBeUndefined();
  });

  it('speaks English', () => {
    setLocale('en');
    expect(dialogTexts(dialogOf('explorer-hat', funded()))).toEqual([
      'Explorer Hat',
      'Finish level Park\u00a08',
      'or use a key',
      'Later',
      'Use (you have 1)',
    ]);
    expect(dialogTexts(dialogOf('crown', funded()))[1]).toBe('Get 3 stars on level Playground\u00a010');
  });

  it('takes every tap itself and has no window for a thing that is owned or unknown', () => {
    const view = dialogOf('explorer-hat', funded());
    const [, later] = dialogItems(view);
    expect(
      tapEvent(view, centre(later?.rect ?? view.base.items[0]?.rect ?? { x: 0, y: 0, width: 0, height: 0 })),
    ).toEqual({
      type: 'back',
    });
    expect(tapEvent(view, centre(find(view, 'tab:top').rect))).toBeUndefined();
    expect(dialogOf('explorer-hat', earned('explorer-hat')).dialog).toBeUndefined();
    expect(dialogOf('nope', funded()).dialog).toBeUndefined();
  });

  it.each(SCREENS)('stays inside the screen with touchable buttons on $name', ({ size, safe }) => {
    for (const progress of [funded(), freshProgress()]) {
      const view = dialogOf('explorer-hat', progress, { size, safe });
      const card = view.dialog?.dialog;
      expect(card).toBeDefined();
      if (!card) return;
      expect(card.x).toBeGreaterThanOrEqual(safe.left);
      expect(card.x + card.width).toBeLessThanOrEqual(size.width - safe.right);
      expect(card.y).toBeGreaterThanOrEqual(safe.top);
      expect(card.y + card.height).toBeLessThanOrEqual(size.height - safe.bottom);
      const inside = (r: Rect): boolean =>
        r.x >= card.x &&
        r.y >= card.y &&
        r.x + r.width <= card.x + card.width &&
        r.y + r.height <= card.y + card.height;
      for (const item of dialogItems(view)) expect(inside(item.rect)).toBe(true);
      for (const item of dialogItems(view).filter((i) => i.event)) {
        expect(item.rect.height).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(item.rect.width).toBeGreaterThanOrEqual(MIN_TARGET);
      }
      for (const spec of layerTexts(view.dialog ?? { items: [], texts: [], icons: [] })) {
        expect(spec.box.y).toBeGreaterThanOrEqual(card.y);
        expect(spec.box.y + spec.box.height).toBeLessThanOrEqual(card.y + card.height);
      }
    }
  });
});
