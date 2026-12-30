import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUE } from '../../content/skins';
import { WORLDS } from '../../content/worlds';
import { freshProgress, ownsSkin, resolveLook, type Progress } from '../../core';
import { setLocale } from '../locale';
import { thumbnailPlacement } from '../paintLook';
import { lookPictures } from '../riderArt';
import { MINE_GRANT, MINE_THINGS } from '../testFixtures';
import { t } from '../uiStrings';
import { keysView } from './keysView';
import { shownSkins } from './lookPages';
import { lookView } from './lookView';
import { reduceMenu } from './menuFlow';
import { layerTexts, menuView } from './menuView';
import { rewardView } from './rewardView';

const screen = { width: 568, height: 320 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const TABS = ['head', 'top', 'hair'] as const;
const BEFORE = { ...CATALOGUE, skins: CATALOGUE.skins.filter((s) => !MINE_THINGS.some((id) => id === s.id)) };
const SAVES: readonly (readonly [string, Progress])[] = [
  ['a fresh save', freshProgress()],
  ['four keys', { ...freshProgress(), packs: ['keys_1', 'keys_3'] }],
  ['all keys', { ...freshProgress(), packs: ['keys_all'] }],
];
const prices = { status: 'ready', prices: { keys_1: '4,99', keys_3: '9,99', keys_all: '19,99' } } as const;
const shop = (progress: Progress): ReturnType<typeof keysView> =>
  keysView({ screen: 'keys', prices, busy: false }, progress, WORLDS, screen, safe);

afterEach(() => {
  setLocale('pl');
});

describe('a player before the mine levels exist', () => {
  it.each(SAVES)('sees the same cards and the same pages on the Look screen with %s', (_name, progress) => {
    for (const tab of TABS) {
      expect(shownSkins(CATALOGUE, WORLDS, tab)).toEqual(shownSkins(BEFORE, WORLDS, tab));
      for (const page of [0, 1]) {
        expect(lookView(tab, page, screen, safe, progress, WORLDS, CATALOGUE)).toEqual(
          lookView(tab, page, screen, safe, progress, WORLDS, BEFORE),
        );
      }
    }
  });

  it('is told of only the nine things that keys open today', () => {
    const texts = layerTexts(shop(freshProgress())).map(({ text }) => text);
    expect(texts).toContain(t('keys.left', { n: 9 }));
  });

  it.each(SAVES)('sees no mine thing on the key packs with %s', (_name, progress) => {
    const worn = shop(progress).items.flatMap(({ picture }) =>
      picture && 'look' in picture ? [picture.look.head, picture.look.top, picture.look.hair] : [],
    );
    for (const id of MINE_THINGS) expect(worn, id).not.toContain(id);
  });
});

describe('a keys_all owner before the mine levels exist', () => {
  const owner: Progress = { ...freshProgress(), packs: ['keys_all'] };

  it('holds the right to the two key things but not to the trophy', () => {
    expect(MINE_THINGS.map((id) => ownsSkin(owner, CATALOGUE, id))).toEqual([true, true, false]);
  });

  it.each([
    ['bun', 'hair'],
    ['dungarees', 'top'],
    ['miner-helmet', 'head'],
  ] as const)('cannot reach %s from the Look screen', (id, tab) => {
    const state = { screen: 'look', tab, page: 0 } as const;
    for (const [, progress] of SAVES) {
      expect(reduceMenu(state, { type: 'locked', id }, WORLDS, progress)).toBe(state);
    }
    const saved = { ...owner, look: { [tab]: id } };
    expect(resolveLook(saved, CATALOGUE, WORLDS)[tab]).not.toBe(id);
    const cards = lookView(tab, 0, screen, safe, saved, WORLDS, CATALOGUE).items.map((item) => item.id);
    expect(cards).not.toContain(`skin:${id}`);
  });
});

describe('a player once a level gives the mine things', () => {
  const worlds = [...WORLDS, MINE_GRANT];

  it('finds each in its tab of the Look screen', () => {
    expect(TABS.map((tab) => shownSkins(CATALOGUE, worlds, tab).at(-1)?.id)).toEqual([
      'miner-helmet',
      'dungarees',
      'bun',
    ]);
  });

  it.each([
    ['bun', 'hair', 'Kok', 'Bun'],
    ['dungarees', 'top', 'Ogrodniczki górnika', 'Miner Dungarees'],
    ['miner-helmet', 'head', 'Kask z lampką', 'Miner Helmet'],
  ])('is shown %s as a new reward with its name', (id, kind, pl, en) => {
    const window = { kind: 'reward', reward: { kind: 'skin', id, when: 'complete' } } as const;
    const progress = { ...freshProgress(), rewards: [`skin:${id}`] };
    const view = rewardView(window, progress, worlds, screen, safe);
    expect(view).toMatchObject({ name: pl, picture: { kind } });
    setLocale('en');
    expect(rewardView(window, progress, worlds, screen, safe)?.name).toBe(en);
  });
});

describe('the cards and the reward window of the mine things', () => {
  const worlds = [...WORLDS, MINE_GRANT];
  const screens = [
    ['568x320 notched', screen, { top: 0, right: 59, bottom: 21, left: 59 }],
    ['640x360', { width: 640, height: 360 }, safe],
    ['844x390', { width: 844, height: 390 }, safe],
  ] as const;
  const owned = { ...freshProgress(), rewards: MINE_THINGS.map((id) => `skin:${id}`) };
  const overflow = (
    kind: 'head' | 'hair' | 'top',
    look: Parameters<typeof lookPictures>[0],
    box: { readonly width: number; readonly height: number },
  ): number => {
    const art = lookPictures(look)[kind === 'top' ? 'top' : 'head'];
    const { scale, at } = thumbnailPlacement(kind, art, box);
    return Math.max(
      -(at.x + art.left * scale),
      -(at.y + art.top * scale),
      at.x + (art.left + art.width) * scale - box.width,
      at.y + (art.top + art.height) * scale - box.height,
    );
  };

  it.each(screens)('keep every drawing whole on %s', (_name, size, insets) => {
    for (const progress of [freshProgress(), owned]) {
      for (const [index, id] of MINE_THINGS.entries()) {
        const tab = (['hair', 'top', 'head'] as const)[index] ?? 'head';
        const card = [0, 1]
          .flatMap((page) => menuView({ screen: 'look', tab, page }, worlds, progress, size, insets).base.items)
          .find((item) => item.id === `skin:${id}`);
        const picture = card?.picture;
        if (!card || !picture || picture.kind === 'scene') throw new Error(`no card of ${id}`);
        expect(overflow(picture.kind, picture.look, picture.rect), id).toBeLessThanOrEqual(0.001);
        expect(picture.rect.y + picture.rect.height, id).toBeLessThanOrEqual(card.rect.y + card.rect.height);
        expect(picture.rect.x + picture.rect.width, id).toBeLessThanOrEqual(card.rect.x + card.rect.width);

        const window = { kind: 'reward', reward: { kind: 'skin', id, when: 'complete' } } as const;
        const shown = rewardView(window, progress, worlds, size, insets)?.picture;
        if (!shown || !('look' in shown) || shown.kind === 'scene') throw new Error(`no window for ${id}`);
        expect(overflow(shown.kind, shown.look, shown.rect), id).toBeLessThanOrEqual(0.001);
      }
    }
  });
});
