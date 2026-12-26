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
  clouds: 'puffy',
  horizon: 'hills',
  barrier: 'picket',
  trees: [{ kind: 'round', at: 0.2, scale: 1, foliage: '#57b65a' }],
  props: [{ kind: 'lamp', at: 0.5 }],
  sunAt: { anchor: 'top', offset: 100, size: 80 },
  snow: false,
};
const [tree] = valid.trees;
const [prop] = valid.props;

describe('themes', () => {
  it.each(WORLDS.map((w) => [w.id, w.theme] as const))('resolves the theme of world %s (%s)', (_id, theme) => {
    expect(themeOf(theme).slide).toBeGreaterThan(0);
  });

  it('fails loudly on an unknown theme id', () => {
    expect(() => themeOf('nope')).toThrow('unknown theme nope');
  });

  it('turns hex strings into colour numbers', () => {
    expect(parseTheme('t', valid)).toMatchObject({
      sky: 0xbfe6ff,
      slide: 0xff7a1a,
      trees: [{ kind: 'round', at: 0.2, scale: 1, foliage: 0x57b65a }],
      props: [{ kind: 'lamp', at: 0.5 }],
      sunAt: valid.sunAt,
      snow: false,
    });
  });

  it('gives a tree its full light patch unless the theme dims it', () => {
    expect(parseTheme('t', valid).trees[0]?.shine).toBe(1);
    expect(parseTheme('t', { ...valid, trees: [{ ...tree, shine: 0.6 }] }).trees[0]?.shine).toBe(0.6);
  });

  it.each([
    { sky: 'bfe6ff' },
    { slide: '#fff' },
    { post: 12 },
    { snow: 'yes' },
    { sun: undefined },
    { clouds: 'storm' },
    { horizon: 'sea' },
    { barrier: undefined },
    { trees: 'round' },
    { trees: [{ ...tree, kind: 'palm' }] },
    { trees: [{ ...tree, at: 1.2 }] },
    { trees: [{ ...tree, scale: -1 }] },
    { trees: [{ ...tree, foliage: 'green' }] },
    { trees: [null] },
    { trees: [{ ...tree, shine: 1.5 }] },
    { trees: [{ ...tree, shine: -0.1 }] },
    { trees: [{ ...tree, shine: 'dim' }] },
    { props: undefined },
    { props: [{ ...prop, kind: 'swing' }] },
    { props: [{ ...prop, at: '0.5' }] },
    { sunAt: undefined },
    { sunAt: { ...valid.sunAt, anchor: 'middle' } },
    { sunAt: { ...valid.sunAt, offset: Number.NaN } },
    { sunAt: { ...valid.sunAt, size: -80 } },
    { sunAt: { ...valid.sunAt, size: 0 } },
  ])('rejects %j', (patch) => {
    expect(() => parseTheme('t', { ...valid, ...patch })).toThrow('theme t');
  });

  it.each([{ horizon: 'mountains' }, { barrier: 'snowfence' }, { props: [{ kind: 'snowman', at: 0.8 }] }])(
    'accepts the winter scenery %j',
    (patch) => {
      expect(() => parseTheme('t', { ...valid, ...patch })).not.toThrow();
    },
  );

  it('accepts a sun centred on its anchor line', () => {
    expect(parseTheme('t', { ...valid, sunAt: { ...valid.sunAt, offset: 0 } }).sunAt.offset).toBe(0);
  });
});
