import { describe, expect, it } from 'vitest';
import { parseTheme, themeOf } from './themes';
import { WORLDS } from './worlds';

const valid = {
  sky: '#bfe6ff',
  hills: '#a5d8b0',
  ground: '#57b65a',
  slide: '#ff7a1a',
  post: '#3f7fd6',
  sun: '#ffd84d',
  pit: '#f2d28b',
  trees: 'round',
  snow: false,
};

describe('themes', () => {
  it.each(WORLDS.map((w) => [w.id, w.theme] as const))('resolves the theme of world %s (%s)', (_id, theme) => {
    expect(themeOf(theme).slide).toBeGreaterThan(0);
  });

  it('fails loudly on an unknown theme id', () => {
    expect(() => themeOf('nope')).toThrow('unknown theme nope');
  });

  it('turns hex strings into colour numbers', () => {
    expect(parseTheme('t', valid)).toMatchObject({ sky: 0xbfe6ff, slide: 0xff7a1a, trees: 'round', snow: false });
  });

  it.each([{ sky: 'bfe6ff' }, { slide: '#fff' }, { post: 12 }, { trees: 'palm' }, { snow: 'yes' }, { sun: undefined }])(
    'rejects %j',
    (patch) => {
      expect(() => parseTheme('t', { ...valid, ...patch })).toThrow('theme t');
    },
  );
});
