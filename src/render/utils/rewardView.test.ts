import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, type Reward } from '../../core';
import { setLocale } from '../locale';
import { menuView } from './menuView';
import { rewardView } from './rewardView';

const screen = { width: 640, height: 360 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const rewardOf = (id: string): Reward => {
  const reward = WORLDS.flatMap((w) => w.levels.flatMap((l) => (l.reward?.id === id ? [l.reward] : []))).at(0);
  if (!reward) throw new Error(`no level gives ${id}`);
  return reward;
};
const earned = (id: string): ReturnType<typeof freshProgress> => ({ ...freshProgress(), rewards: [`skin:${id}`] });
const view = (id: string): ReturnType<typeof rewardView> =>
  rewardView({ kind: 'reward', reward: rewardOf(id) }, earned(id), WORLDS, screen, safe);

afterEach(() => {
  setLocale('pl');
});

describe('rewardView', () => {
  it('draws a hat as a head, a top as a garment and a hairstyle as a head without a hat, as on the Look screen', () => {
    expect(view('cap')?.picture).toMatchObject({ kind: 'head', muted: false, look: { head: 'cap' } });
    expect(view('hoodie')?.picture).toMatchObject({ kind: 'top', look: { top: 'hoodie' } });
    expect(view('ponytail')?.picture).toMatchObject({ kind: 'hair', look: { head: 'none', hair: 'ponytail' } });
  });

  it('names the thing and words the window in Polish and in English', () => {
    expect(view('hoodie')).toMatchObject({
      title: 'Nowa nagroda!',
      name: 'Bluza z kapturem',
      later: 'Później',
      action: 'Załóż',
    });
    setLocale('en');
    expect(view('hoodie')).toMatchObject({ title: 'New reward!', name: 'Hoodie', later: 'Later', action: 'Wear it' });
  });

  it('puts the picture in the box of the layout', () => {
    const shown = view('cap');
    expect(shown?.picture.rect).toEqual(shown?.layout.picture);
  });

  it('has nothing to show for a thing the game does not know', () => {
    expect(
      rewardView(
        { kind: 'reward', reward: { kind: 'skin', id: 'nothing', when: 'complete' } },
        freshProgress(),
        WORLDS,
        screen,
        safe,
      ),
    ).toBeUndefined();
  });
});

describe('the view of a new world', () => {
  const world = WORLDS[1];
  if (!world) throw new Error('expected a second world');
  const shown = (): ReturnType<typeof rewardView> =>
    rewardView({ kind: 'world', world }, freshProgress(), WORLDS, screen, safe);

  it('pictures the world as its card on the map does, in the box of the layout', () => {
    expect(shown()?.picture).toEqual({ rect: shown()?.layout.preview, theme: world.theme, muted: false, rider: true });
    expect(shown()?.layout.buttons.map((b) => b.id)).toEqual(['later', 'go']);
  });

  it('gives the picture everything but the box of the open card on the world map', () => {
    const progress = {
      ...freshProgress(),
      levels: Object.fromEntries(
        WORLDS.flatMap((w) => w.levels).map((level) => [level.id, { stars: 3 as const, bestScore: 1, attempts: 1 }]),
      ),
    };
    const card = menuView({ screen: 'worldMap', page: 0 }, WORLDS, progress, screen, safe).base.items.find(
      (item) => item.id === `world:${world.id}`,
    );
    if (!card?.preview) throw new Error('no card of the world on the map');
    expect(shown()?.picture).toEqual({ ...card.preview, rect: shown()?.layout.preview });
  });

  it('words the window in Polish and in English', () => {
    expect(shown()).toMatchObject({ title: 'Nowy świat!', name: 'Park', later: 'Później', action: 'Jedziemy!' });
    setLocale('en');
    expect(shown()).toMatchObject({ title: 'New world!', name: 'Park', later: 'Later', action: "Let's go!" });
  });
});
