import { describe, expect, it } from 'vitest';
import { parseTheme, themeOf } from './themes';
import themes from './themes.json';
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

  const arch = { radius: 112, band: 7, alpha: 0.28, below: 48 };
  const look = {
    stripes: ['#e8322f', '#1f8fff'],
    trackWidth: 12,
    farWall: '#2662a1',
    joint: '#2f8fe8',
    narrowJoint: 2,
    rung: '#bfe4ff',
    deck: '#ffffff',
    handrail: 'loops',
    floor: 'clouds',
    skyArch: arch,
    horizon: 'cloudbanks',
    barrier: 'cloudbank',
  };

  it('reads the optional look of a theme', () => {
    expect(parseTheme('t', { ...valid, ...look })).toMatchObject({
      stripes: [0xe8322f, 0x1f8fff],
      trackWidth: 12,
      farWall: 0x2662a1,
      joint: 0x2f8fe8,
      narrowJoint: 2,
      rung: 0xbfe4ff,
      deck: 0xffffff,
      handrail: 'loops',
      floor: 'clouds',
      skyArch: arch,
      horizon: 'cloudbanks',
      barrier: 'cloudbank',
    });
  });

  it('leaves the optional look out of a theme that does not name it', () => {
    expect(Object.keys(parseTheme('t', valid)).sort()).toEqual(Object.keys(valid).sort());
  });

  it.each([
    { stripes: [] },
    { stripes: '#e8322f' },
    { stripes: ['red'] },
    { trackWidth: 0 },
    { trackWidth: 15 },
    { trackWidth: '12' },
    { farWall: 'navy' },
    { joint: 1 },
    { narrowJoint: 0 },
    { narrowJoint: 4 },
    { narrowJoint: '2' },
    { rung: '#fff' },
    { deck: null },
    { handrail: 'bars' },
    { floor: 'sand' },
    { skyArch: 'rainbow' },
    { skyArch: { ...arch, radius: 0 } },
    { skyArch: { ...arch, band: -1 } },
    { skyArch: { ...arch, alpha: 2 } },
    { skyArch: { ...arch, below: undefined } },
    { stripes: undefined },
  ])('rejects the look %j', (patch) => {
    expect(() => parseTheme('t', { ...valid, ...look, ...patch })).toThrow('theme t');
  });

  const roofed = {
    ceiling: 'rock',
    lode: 'crystals',
    floor: 'rock',
    horizon: 'cavern',
    barrier: 'boulders',
    clouds: 'none',
    rail: { sleeper: '#c98a4b', buffer: '#e0392f' },
  };

  it('reads a roof and a rail', () => {
    expect(parseTheme('t', { ...valid, ...roofed })).toMatchObject({
      ceiling: 'rock',
      clouds: 'none',
      rail: { sleeper: 0xc98a4b, buffer: 0xe0392f },
    });
    expect(parseTheme('t', { ...valid, ...roofed, glow: 0.34 }).glow).toBe(0.34);
  });

  const boards = { body: '#b97a45', plank: '#a06434', strap: '#8a4a2c' };

  it('reads a cart on a rail', () => {
    expect(parseTheme('t', { ...valid, ...roofed, cart: boards }).cart).toEqual({
      body: 0xb97a45,
      plank: 0xa06434,
      strap: 0x8a4a2c,
    });
    expect(parseTheme('t', { ...valid, ...roofed })).not.toHaveProperty('cart');
  });

  it('gives a cart to the one theme with a rail to put it on', () => {
    const withCart = Object.keys(themes).filter((id) => themeOf(id).cart !== undefined);
    expect(withCart).toEqual(['mine']);
  });

  it.each([{ cart: 'wood' }, { cart: { body: '#b97a45' } }, { cart: boards, rail: undefined }])(
    'rejects the cart %j',
    (patch) => {
      expect(() => parseTheme('t', { ...valid, ...roofed, ...patch })).toThrow('theme t');
    },
  );

  it.each([
    { ceiling: 'glass' },
    { lode: 'gold' },
    { rail: 'wood' },
    { rail: { sleeper: '#c98a4b' } },
    { rail: { sleeper: 'brown', buffer: '#e0392f' } },
    { glow: 0 },
    { glow: 2 },
    { glow: '0.3' },
    { stripes: ['#e8322f'] },
  ])('rejects the roofed look %j', (patch) => {
    expect(() => parseTheme('t', { ...valid, ...roofed, ...patch })).toThrow('theme t');
  });

  it('accepts a sun centred on its anchor line', () => {
    expect(parseTheme('t', { ...valid, sunAt: { ...valid.sunAt, offset: 0 } }).sunAt.offset).toBe(0);
  });
});
