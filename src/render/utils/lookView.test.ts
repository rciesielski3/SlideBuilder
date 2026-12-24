import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, resolveLook, type Progress } from '../../core';
import { CATALOGUE, HAIR_COLOURS } from '../../content/skins';
import { setLocale } from '../locale';
import { thumbnailPlacement } from '../paintLook';
import { lookPictures, riderArt } from '../riderArt';
import { UI } from '../theme';
import { centre } from '../ui/items';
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
const LOOK_STATE = (tab: LookTab): MenuState => ({ screen: 'look', tab });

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

  it('puts on an owned thing with a tap and does nothing for the worn or a locked one', () => {
    const view = viewOf('head', earned('cap'));
    expect(find(view, 'skin:cap').event).toEqual({ type: 'wear', id: 'cap' });
    expect(find(view, 'skin:none').event).toEqual({ type: 'wear', id: 'none' });
    expect(find(view, 'skin:helmet').event).toBeUndefined();
    expect(find(view, 'skin:crown').event).toBeUndefined();
    const locked = find(view, 'skin:crown');
    expect(tapEvent(view, centre(locked.rect))).toBeUndefined();
  });

  it('names where a locked thing comes from and marks a trophy with three stars', () => {
    const view = viewOf('head');
    const crown = find(view, 'skin:crown');
    expect(crown.texts.map((t) => t.text)).toEqual(['Plac zabaw 10']);
    expect(crown.icons.filter((i) => i.kind === 'star')).toHaveLength(3);
    expect(crown.icons.some((i) => i.kind === 'lock')).toBe(true);
    const hat = find(view, 'skin:explorer-hat');
    expect(hat.texts.map((t) => t.text)).toEqual(['Park 5']);
    expect(hat.icons.filter((i) => i.kind === 'star')).toHaveLength(0);
  });

  it('names a thing in the language of the game', () => {
    setLocale('en');
    const view = viewOf('top', earned('hoodie'));
    expect(texts(view)).toEqual(expect.arrayContaining(['Head', 'Top', 'Hair', 'Look', 'T-Shirt']));
    expect(find(view, 'skin:explorer-jacket').texts.map((t) => t.text)).toEqual(['Park 10']);
  });

  it('hides the winter things, which no level of the game gives', () => {
    const ids = (tab: LookTab): string[] =>
      viewOf(tab)
        .base.items.filter((i) => i.id.startsWith('skin:'))
        .map((i) => i.id);
    expect(ids('head')).not.toContain('skin:pompom-hat');
    expect(ids('top')).not.toContain('skin:ski-jacket');
  });

  it('has no prices, keys or prompts to buy anything', () => {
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
    const art = picture.kind === 'top' ? lookPictures(picture.look).top : riderArt(picture.look).head;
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
            // the lock reaches 12 above its centre and 10 below it; a star 7 and the badge 11 every way
            const reach =
              icon.kind === 'lock'
                ? { w: 9, up: 12, down: 10 }
                : icon.kind === 'worn'
                  ? { w: 11, up: 11, down: 11 }
                  : { w: 7, up: 7, down: 7 };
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
      const art = riderArt(picture.look).head;
      const { scale } = thumbnailPlacement('hair', art, picture.rect);
      expect(art.width * scale, card.id).toBeGreaterThanOrEqual(0.7 * card.rect.width);
      expect(picture.rect.width, card.id).toBeGreaterThan(card.rect.width - 12);
      for (const icon of card.icons) expect(icon.at.y, `${card.id} ${icon.kind}`).toBeLessThan(picture.rect.y);
    }
  });
});
