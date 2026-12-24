import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS } from '../../content/worlds';
import { freshProgress, type Reward } from '../../core';
import { setLocale } from '../locale';
import { rewardView } from './rewardView';

const screen = { width: 640, height: 360 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const rewardOf = (id: string): Reward => {
  const reward = WORLDS.flatMap((w) => w.levels.flatMap((l) => (l.reward?.id === id ? [l.reward] : []))).at(0);
  if (!reward) throw new Error(`no level gives ${id}`);
  return reward;
};
const earned = (id: string): ReturnType<typeof freshProgress> => ({ ...freshProgress(), rewards: [`skin:${id}`] });
const view = (id: string): ReturnType<typeof rewardView> => rewardView(rewardOf(id), earned(id), WORLDS, screen, safe);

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
      wear: 'Załóż',
    });
    setLocale('en');
    expect(view('hoodie')).toMatchObject({ title: 'New reward!', name: 'Hoodie', later: 'Later', wear: 'Wear it' });
  });

  it('puts the picture in the box of the layout', () => {
    const shown = view('cap');
    expect(shown?.picture.rect).toEqual(shown?.layout.picture);
  });

  it('has nothing to show for a thing the game does not know', () => {
    expect(
      rewardView({ kind: 'skin', id: 'nothing', when: 'complete' }, freshProgress(), WORLDS, screen, safe),
    ).toBeUndefined();
  });
});
