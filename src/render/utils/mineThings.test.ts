import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUE } from '../../content/skins';
import { WORLDS } from '../../content/worlds';
import { freshProgress, type Progress } from '../../core';
import { setLocale } from '../locale';
import { MINE_GRANT, MINE_THINGS } from '../testFixtures';
import { t } from '../uiStrings';
import { keysView } from './keysView';
import { shownSkins } from './lookPages';
import { lookView } from './lookView';
import { layerTexts } from './menuView';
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
