import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, LOOK_SLOTS, type Look } from '../core';
import { HAIR_COLOURS, SKINS } from '../content/skins';
import today from './lookArt/todayRider.fixture.json';
import { paintedSpots, recordPaint } from './lookArt/recordingContext';
import { TOPS } from './lookArt/tops';
import { deckHeadTop, lookPictures, paintFigure, riderArt, RIDER_ART, type ArtName } from './riderArt';
import { deckFigure, HELMET_TOP, PART_BOUNDS, riderRadius, STANDING_UNIT } from './utils/riderPose';
import { SHOWCASE_NODES } from './utils/showcase';

const NAMES = ['arm2', 'leg', 'torso', 'arm', 'head', 'headSurprised', 'standing'] as const;

const drawn = (look: Look, name: ArtName): ReturnType<typeof recordPaint> => recordPaint(riderArt(look)[name].paint);

const wearing = (change: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...change });

const items = (): (readonly [string, 'head' | 'top' | 'hair'])[] => SKINS.map((k) => [k.id, k.slot] as const);

const SLOT_KEY = { head: 'head', top: 'top', hair: 'hair' } as const;

describe('the rider with the default look', () => {
  it.each(NAMES)('keeps its recorded drawing of the %s', (name) => {
    const was = today[name];
    const art = RIDER_ART[name];
    expect([art.left, art.top, art.width, art.height, art.unit, art.pivotY]).toEqual(was.box);
    expect(JSON.parse(JSON.stringify(recordPaint(art.paint)))).toEqual(was.ops);
  });

  it('is what an empty look shows', () => {
    expect(riderArt({ ...DEFAULT_LOOK })).toBe(RIDER_ART);
  });
});

describe('every thing of the look', () => {
  const items = SKINS.map((s) => [s.id, s.slot] as const);

  it.each(items)('%s is drawn on the standing rider and on the head of the seated one', (id, slot) => {
    const look = wearing({ [SLOT_KEY[slot]]: id });
    for (const name of ['standing', 'head', 'headSurprised', 'torso', 'arm', 'arm2'] as const) {
      expect(drawn(look, name).length, name).toBeGreaterThan(0);
    }
    const art = riderArt(look);
    expect(art.standing.width).toBeGreaterThan(0);
    expect(art.head.height).toBeGreaterThan(0);
  });

  it.each(items)('%s keeps the figure inside the box it is drawn in', (id, slot) => {
    const { head, standing } = riderArt(wearing({ [SLOT_KEY[slot]]: id }));
    const base = riderArt(DEFAULT_LOOK);
    for (const [art, plain] of [
      [head, base.head],
      [standing, base.standing],
    ] as const) {
      expect(art.left).toBeLessThanOrEqual(plain.left);
      expect(art.top).toBeLessThanOrEqual(plain.top);
      expect(art.left + art.width).toBeGreaterThanOrEqual(plain.left + plain.width);
      expect(art.top + art.height).toBeGreaterThanOrEqual(plain.top + plain.height);
    }
  });

  it('opens the box for what reaches out of the face', () => {
    const plain = riderArt(DEFAULT_LOOK);
    const reaching: readonly [Partial<Look>, 'left' | 'top' | 'right' | 'bottom'][] = [
      [{ head: 'crown' }, 'top'],
      [{ head: 'cap' }, 'right'],
      [{ head: 'explorer-hat' }, 'left'],
      [{ hair: 'ponytail' }, 'left'],
      [{ hair: 'long' }, 'bottom'],
    ];
    for (const [change, side] of reaching) {
      const art = riderArt(wearing(change)).head;
      const edge = { left: art.left, top: art.top, right: art.left + art.width, bottom: art.top + art.height };
      const was = {
        left: plain.head.left,
        top: plain.head.top,
        right: plain.head.left + plain.head.width,
        bottom: plain.head.top + plain.head.height,
      };
      expect(Math.abs(edge[side]), JSON.stringify(change)).toBeGreaterThan(Math.abs(was[side]));
    }
  });

  it('colours the seated body from the top and keeps the legs', () => {
    const base = riderArt(DEFAULT_LOOK);
    const hoodie = riderArt(wearing({ top: 'hoodie' }));
    expect(drawn(wearing({ top: 'hoodie' }), 'torso')).not.toEqual(drawn(DEFAULT_LOOK, 'torso'));
    expect(drawn(wearing({ top: 'hoodie' }), 'arm')).not.toEqual(drawn(DEFAULT_LOOK, 'arm'));
    expect(drawn(wearing({ top: 'hoodie' }), 'leg')).toEqual(drawn(DEFAULT_LOOK, 'leg'));
    expect(hoodie.torso.width).toBe(base.torso.width);
  });

  it('draws the pattern of a top on the seated rider', () => {
    const plain = drawn(wearing({ top: 'tshirt' }), 'torso').length;
    for (const top of ['striped-tee', 'hoodie', 'explorer-jacket', 'ski-jacket', 'hawaiian-shirt', 'dungarees']) {
      expect(drawn(wearing({ top }), 'torso').length, top).toBeGreaterThan(plain);
    }
  });

  it('draws the hair colour into every hairdo with hair on the head', () => {
    for (const hair of ['short', 'long', 'ponytail', 'emo', 'bun']) {
      for (const colour of HAIR_COLOURS) {
        const hex = `#${colour.hex.toString(16).padStart(6, '0')}`;
        const ops = JSON.stringify(drawn(wearing({ hair, head: 'none', hairColor: colour.id }), 'head'));
        expect(ops, `${hair} ${colour.id}`).toContain(hex);
      }
    }
  });

  it('shows no hair at all for a bald head', () => {
    for (const colour of HAIR_COLOURS) {
      const hex = `#${colour.hex.toString(16).padStart(6, '0')}`;
      expect(
        JSON.stringify(drawn(wearing({ hair: 'bald', head: 'none', hairColor: colour.id }), 'head')),
      ).not.toContain(hex);
    }
  });

  it('hides the crown of the hair under a hat but not under a crown or a bare head', () => {
    const hairOps = (head: string): boolean =>
      JSON.stringify(drawn(wearing({ head }), 'head')).includes('M-100 20 Q-122 -70');
    expect(hairOps('helmet')).toBe(false);
    expect(hairOps('cap')).toBe(false);
    expect(hairOps('crown')).toBe(true);
    expect(hairOps('none')).toBe(true);
  });

  it('keeps the side bangs out from under a hat', () => {
    const fringe = (head: string): boolean =>
      JSON.stringify(drawn(wearing({ hair: 'emo', head }), 'head')).includes('M22 -14 H98');
    expect(fringe('helmet')).toBe(true);
    expect(fringe('none')).toBe(false);
  });

  it('tucks long hair under a covered head and lets it hang behind a bare one or a crown', () => {
    const behind = (head: string, hair: string): string => {
      const art = riderArt(wearing({ head, hair })).hair;
      if (!art) throw new Error('expected loose hair');
      return JSON.stringify(recordPaint(art.paint));
    };
    const BACK = 'M-60 -90 Q-132 -40';
    const TUCKED = 'M-70 -10 Q-112 4';
    for (const head of ['helmet', 'cap', 'explorer-hat', 'pompom-hat', 'propeller-cap', 'top-hat', 'miner-helmet']) {
      expect(behind(head, 'long'), head).toContain(TUCKED);
      expect(behind(head, 'long'), head).not.toContain(BACK);
    }
    for (const head of ['none', 'crown']) {
      expect(behind(head, 'long'), head).toContain(BACK);
      expect(behind(head, 'long'), head).not.toContain(TUCKED);
    }
  });

  it.each([
    ...SKINS.filter((s) => s.slot === 'head').map((s) => [s.id, 'bun'] as const),
    ...SKINS.filter((s) => s.slot === 'hair' && s.id !== 'bald').map((s) => ['miner-helmet', s.id] as const),
  ])('paints every hair colour under %s with %s, on the slide, on the ground and on the cards', (head, hair) => {
    for (const { id, hex } of HAIR_COLOURS) {
      const look = wearing({ head, hair, hairColor: id });
      const { head: seated, standing, hair: loose } = riderArt(look);
      const layers = hair === 'long' || hair === 'ponytail' ? [loose, standing] : [seated, standing];
      for (const art of [...layers, lookPictures(look).head, lookPictures(look).relaxed]) {
        if (!art) throw new Error('no hair layer');
        const fills = recordPaint(art.paint).map(([, , style]) => style);
        expect(fills, id).toContain(`fill #${hex.toString(16).padStart(6, '0')} a1`);
      }
    }
  });

  it('keeps the bun under a covering hat in the hair colour', () => {
    for (const { id, hex } of HAIR_COLOURS) {
      const knot = drawn(wearing({ hair: 'bun', hairColor: id }), 'head').filter(
        ([op, path]) => op === 'fill' && path.startsWith('E-112,'),
      );
      expect(
        knot.map(([, , style]) => style),
        id,
      ).toEqual([`fill #${hex.toString(16).padStart(6, '0')} a1`]);
    }
  });

  it('gives only the hair that hangs below the chin a layer of its own, and the cards still show all of it', () => {
    for (const hair of ['short', 'emo', 'bald', 'bun']) expect(riderArt(wearing({ hair })).hair, hair).toBeUndefined();
    for (const hair of ['long', 'ponytail']) {
      const look = wearing({ hair });
      const layer = riderArt(look).hair;
      if (!layer) throw new Error('expected loose hair');
      const paths = recordPaint(layer.paint).map(([, path]) => path);
      const head = drawn(look, 'head').map(([, path]) => path);
      const card = recordPaint(lookPictures(look).head.paint).map(([, path]) => path);
      expect(paths.length, hair).toBeGreaterThan(0);
      expect(
        head.some((path) => paths.includes(path)),
        hair,
      ).toBe(false);
      expect(
        paths.every((path) => card.includes(path)),
        hair,
      ).toBe(true);
    }
  });

  it('draws a hairdo without a tucked form the same under any hat', () => {
    const behind = (head: string): unknown => drawn(wearing({ head, hair: 'short' }), 'head').slice(0, 2);
    expect(behind('helmet')).toEqual(behind('none'));
  });

  it('trims the face and the hair behind it above the brim of a narrow hat', () => {
    const trimmed = (look: Look): { clip: string; inside: number } | undefined => {
      const ops = drawn(look, 'head');
      const at = ops.findIndex(([op]) => op === 'clip');
      const clip = ops[at];
      if (clip === undefined) return undefined;
      const end = ops.findIndex(([op], i) => i > at && op === 'restore');
      return {
        clip: clip[1],
        inside: ops.slice(at, end).filter(([op]) => op === 'fill' || op === 'stroke').length,
      };
    };
    const hat = trimmed(wearing({ head: 'explorer-hat', hair: 'long' }));
    expect(hat?.clip).toBe('M-250 -12 H250 V400 H-250 Z');
    expect(hat?.inside).toBeGreaterThan(0);
    for (const head of ['helmet', 'cap', 'crown', 'none', 'pompom-hat', 'propeller-cap']) {
      expect(trimmed(wearing({ head, hair: 'long' })), head).toBeUndefined();
    }
  });

  it('trims the standing rider and the seated pictures the same way', () => {
    const clips = (ops: ReturnType<typeof recordPaint>): number => ops.filter(([op]) => op === 'clip').length;
    const look = wearing({ head: 'explorer-hat', hair: 'ponytail' });
    expect(clips(drawn(look, 'standing'))).toBe(2);
    expect(clips(recordPaint(lookPictures(look).relaxed.paint))).toBe(2);
    expect(clips(drawn(wearing({ head: 'helmet' }), 'standing'))).toBe(0);
  });

  it('keeps the ponytail inside the box it is drawn in, under a hat or not', () => {
    for (const head of ['none', 'helmet', 'cap', 'explorer-hat', 'pompom-hat', 'crown', 'propeller-cap', 'top-hat']) {
      const art = riderArt(wearing({ head, hair: 'ponytail' })).head;
      const { hair } = riderArt(wearing({ head, hair: 'ponytail' }));
      if (!hair) throw new Error('expected loose hair');
      const points = [...drawn(wearing({ head, hair: 'ponytail' }), 'head'), ...recordPaint(hair.paint)]
        .filter(([op]) => op === 'fill')
        .flatMap(([, path]) => path.match(/-?\d+ -?\d+/g) ?? []);
      for (const point of points) {
        const [x, y] = point.split(' ').map(Number) as [number, number];
        expect(x, `${head} ${point}`).toBeGreaterThanOrEqual(art.left);
        expect(x, `${head} ${point}`).toBeLessThanOrEqual(art.left + art.width);
        expect(y, `${head} ${point}`).toBeGreaterThanOrEqual(art.top);
        expect(y, `${head} ${point}`).toBeLessThanOrEqual(art.top + art.height);
      }
    }
  });

  it.each([
    ['top-hat', 217],
    ['propeller-cap', 172],
  ])('leaves room above the face for the whole of the %s in every picture', (head, reachUp) => {
    const look = wearing({ head });
    const pictures = lookPictures(look);
    for (const art of [riderArt(look).head, riderArt(look).standing, pictures.head, pictures.relaxed]) {
      expect(art.top, head).toBeLessThanOrEqual(-reachUp);
    }
  });

  it('reaches as high above the head as the hat does, and no lower than a helmet', () => {
    expect(deckHeadTop(DEFAULT_LOOK)).toBe(HELMET_TOP);
    expect(deckHeadTop(wearing({ head: 'none' }))).toBe(HELMET_TOP);
    expect(deckHeadTop(wearing({ head: 'helmet' }))).toBe(HELMET_TOP);
    expect(deckHeadTop(wearing({ head: 'cap' }))).toBeCloseTo(0.237);
    expect(deckHeadTop(wearing({ head: 'explorer-hat' }))).toBeCloseTo(0.239);
    expect(deckHeadTop(wearing({ head: 'crown' }))).toBeCloseTo(0.276);
    expect(deckHeadTop(wearing({ head: 'pompom-hat' }))).toBeCloseTo(0.303);
    expect(deckHeadTop(wearing({ head: 'top-hat' }))).toBeCloseTo(0.407);
    expect(deckHeadTop(wearing({ head: 'propeller-cap' }))).toBeCloseTo(0.326);
    expect(deckHeadTop(wearing({ head: 'miner-helmet' }))).toBeCloseTo(0.226);
  });

  it('keeps the bun by the crown of a bare head and under a crown, and low at the nape under a covering hat', () => {
    const knots = (head: string): string[] =>
      drawn(wearing({ head, hair: 'bun' }), 'head')
        .map(([, path]) => path)
        .filter((path) => path.startsWith('E-112,'));
    for (const head of ['none', 'crown']) expect(knots(head), head).toContain('E-112,-62,46,46,0,0,6.283185307179586');
    for (const head of ['helmet', 'cap', 'explorer-hat', 'pompom-hat', 'propeller-cap', 'top-hat', 'miner-helmet']) {
      expect([...new Set(knots(head))], head).toEqual(['E-112,26,42,42,0,0,6.283185307179586']);
    }
  });

  it.each([
    ...SKINS.filter((s) => s.slot === 'head').map((s) => [s.id, 'bun'] as const),
    ...SKINS.filter((s) => s.slot === 'hair').map((s) => ['miner-helmet', s.id] as const),
  ])('paints all of %s with %s inside every picture of the rider', (head, hair) => {
    const look = wearing({ head, hair });
    const { head: face, headSurprised, standing, hair: loose } = riderArt(look);
    const pictures = lookPictures(look);
    for (const art of [face, headSurprised, standing, pictures.head, pictures.relaxed, ...(loose ? [loose] : [])]) {
      for (const { x, y, r } of paintedSpots(art.paint)) {
        expect(x - r).toBeGreaterThanOrEqual(art.left);
        expect(x + r).toBeLessThanOrEqual(art.left + art.width);
        expect(y - r).toBeGreaterThanOrEqual(art.top);
        expect(y + r).toBeLessThanOrEqual(art.top + art.height);
      }
    }
  });

  it('draws an unknown id as the default', () => {
    expect(drawn(wearing({ head: 'nope', top: 'nope', hair: 'nope' }), 'standing')).toEqual(
      drawn(DEFAULT_LOOK, 'standing'),
    );
  });

  it('builds the drawings of a look once', () => {
    const look = wearing({ head: 'crown' });
    expect(riderArt(look)).toBe(riderArt({ ...look }));
  });

  it('covers every slot', () => {
    expect(LOOK_SLOTS).toHaveLength(3);
  });
});

describe('the pictures of the Look screen', () => {
  const paths = (look: Look, picture: 'relaxed' | 'top'): string[] =>
    recordPaint(lookPictures(look)[picture].paint).map(([, path]) => path);

  it('hang the arms at the sides, where the standing rider has them raised', () => {
    const raised = drawn(wearing({ top: 'hoodie' }), 'standing').map(([, path]) => path);
    expect(raised.some((path) => path.includes('Q120 108 134 34'))).toBe(true);
    for (const picture of ['relaxed', 'top'] as const) {
      const hanging = paths(DEFAULT_LOOK, picture);
      expect(
        hanging.some((path) => path.includes('Q88 115')),
        picture,
      ).toBe(false);
      expect(
        hanging.some((path) => path.includes('M54 124 L98 172')),
        picture,
      ).toBe(true);
      expect(
        hanging.some((path) => path.includes('Q120 108 134 34')),
        picture,
      ).toBe(false);
    }
  });

  it('leave the forearm bare under a short sleeve and put a hand at the end of a long one', () => {
    const short = paths(wearing({ top: 'tshirt' }), 'top');
    const long = paths(wearing({ top: 'hoodie' }), 'top');
    expect(short.some((path) => path.includes('M98 172 L108 214'))).toBe(true);
    expect(long.some((path) => path.includes('M98 212'))).toBe(false);
    expect(long.some((path) => path.includes('M54 124 L98 212'))).toBe(true);
  });

  it('puts the bib of the dungarees on the front of the rider and on the card', () => {
    const look = wearing({ top: 'dungarees' });
    const { relaxed, top } = lookPictures(look);
    for (const art of [riderArt(look).standing, relaxed, top]) {
      const denim = recordPaint(art.paint).filter(([, , style]) => style === 'fill #4f8fd6 a1');
      expect(denim.map(([, path]) => path)).toEqual([expect.stringMatching(/^M-46 146 H46/)]);
    }
  });

  it('draw the top without a head or legs, and the whole rider with both', () => {
    const topOnly = recordPaint(lookPictures(DEFAULT_LOOK).top.paint);
    const whole = recordPaint(lookPictures(DEFAULT_LOOK).relaxed.paint);
    expect(topOnly.length).toBeLessThan(whole.length);
    expect(topOnly.some(([, path]) => path.startsWith('E'))).toBe(false);
    expect(whole.some(([, path]) => path.startsWith('E'))).toBe(true);
  });

  it.each(items())('hold %s inside the box the whole rider is drawn in', (id, slot) => {
    const { relaxed } = lookPictures(wearing({ [SLOT_KEY[slot]]: id }));
    const plain = lookPictures(DEFAULT_LOOK).relaxed;
    expect(relaxed.left).toBeLessThanOrEqual(plain.left);
    expect(relaxed.top).toBeLessThanOrEqual(plain.top);
    expect(relaxed.left + relaxed.width).toBeGreaterThanOrEqual(plain.left + plain.width);
    expect(relaxed.pivotY).toBe(plain.pivotY);
  });

  it('are made once per look', () => {
    expect(lookPictures(wearing({ head: 'cap' }))).toBe(lookPictures(wearing({ head: 'cap' })));
  });
});

describe('the cache of drawings', () => {
  it('keeps a bounded number of looks and never drops the default one', () => {
    const colours = HAIR_COLOURS.map((c) => c.id);
    const hairs = SKINS.filter((k) => k.slot === 'hair').map((k) => k.id);
    const heads = SKINS.filter((k) => k.slot === 'head').map((k) => k.id);
    const first = riderArt(wearing({ head: 'cap', hair: 'long' }));
    for (const hairColor of colours)
      for (const hair of hairs) for (const head of heads) riderArt(wearing({ head, hair, hairColor }));
    expect(riderArt(wearing({ head: 'cap', hair: 'long' }))).not.toBe(first);
    expect(riderArt(DEFAULT_LOOK)).toBe(RIDER_ART);
  });
});

describe('the rider on the slide', () => {
  const tops = SKINS.filter((skin) => skin.slot === 'top').map((skin) => skin.id);
  const spotsOf = (look: Look, name: ArtName | 'hair'): ReturnType<typeof paintedSpots> => {
    const art = riderArt(look)[name];
    if (!art) throw new Error(`no ${name}`);
    return paintedSpots(art.paint);
  };

  it.each(tops)('has its own drawing of %s, seen from the side too', (id) => {
    expect(Object.hasOwn(TOPS, id)).toBe(true);
    const ops = drawn(wearing({ top: id }), 'torso');
    const clip = ops.findIndex(([op]) => op === 'clip');
    const end = ops.findIndex(([op], i) => i > clip && op === 'restore');
    expect(clip).toBeGreaterThanOrEqual(0);
    expect(ops.slice(clip + 1, end).filter(([op]) => op === 'fill' || op === 'stroke').length).toBeGreaterThan(0);
  });

  it('puts denim on the side of the seated rider in dungarees', () => {
    const fills = drawn(wearing({ top: 'dungarees' }), 'torso').filter(([, , style]) => style === 'fill #4f8fd6 a1');
    expect(fills.map(([, path]) => path)).toEqual([expect.stringMatching(/^M70 -62 H2/)]);
  });

  it.each(tops)('keeps every part of %s inside its picture and inside the bounds the ground test uses', (top) => {
    for (const name of ['arm2', 'leg', 'torso', 'arm'] as const) {
      const art = riderArt(wearing({ top }))[name];
      const bounds = PART_BOUNDS[name];
      expect(art.unit).toBe(STANDING_UNIT);
      expect(art.left).toBeLessThan(bounds.left);
      expect(art.top).toBeLessThan(bounds.top);
      expect(art.left + art.width).toBeGreaterThan(bounds.right);
      expect(art.top + art.height).toBeGreaterThan(bounds.bottom);
      for (const { x, y, r } of spotsOf(wearing({ top }), name)) {
        expect(x - r, name).toBeGreaterThanOrEqual(bounds.left - 1e-9);
        expect(x + r, name).toBeLessThanOrEqual(bounds.right + 1e-9);
        expect(y - r, name).toBeGreaterThanOrEqual(bounds.top - 1e-9);
        expect(y + r, name).toBeLessThanOrEqual(bounds.bottom + 1e-9);
      }
    }
  });

  it('wears on its feet the shoe of the standing rider, toes towards +x, with the far leg only above and ahead', () => {
    const shoes = (name: ArtName): string[] =>
      drawn(DEFAULT_LOOK, name)
        .filter(([op, path]) => op === 'stroke' && path.includes('q0 -30 32 -30 h10 q32 4 32 30'))
        .map(([, path, style]) => `${path} ${style}`);
    expect(shoes('leg')).toHaveLength(2);
    const style = (shoe: string): string => shoe.slice(shoe.indexOf('stroke'));
    expect(shoes('leg').map(style)).toEqual(shoes('standing').map(style));
    expect(shoes('leg').map((shoe) => shoe.split(' q')[0])).toEqual(['M-12 76', 'M-32 89']);
  });

  it.each(tops)('shows a bare forearm on every arm only under a short sleeve: %s', (top) => {
    const look = wearing({ top });
    const skin = (name: ArtName): number =>
      drawn(look, name).filter(([op, , style]) => op === 'stroke' && style.startsWith('stroke #ffc59b 22')).length;
    const short = TOPS[top]?.short === true;
    expect([skin('arm'), skin('arm2'), skin('standing')]).toEqual(short ? [1, 1, 2] : [0, 0, 0]);
  });

  it.each(tops)('has a hand at the end of both arms in %s, the far arm like the near one', (top) => {
    const look = wearing({ top });
    expect(drawn(look, 'arm2')).toEqual(drawn(look, 'arm'));
    expect(drawn(look, 'arm').some(([, path]) => path.startsWith('E0,56,20,20'))).toBe(true);
  });
});

describe('the figure painted on a world card', () => {
  const ids = (slot: 'head' | 'top'): string[] => SKINS.filter((skin) => skin.slot === slot).map((skin) => skin.id);
  const looks = ids('head').flatMap((head) =>
    ids('top').flatMap((top) =>
      ['long', 'ponytail'].map((hair) => [`${head} ${top} ${hair}`, { ...DEFAULT_LOOK, head, top, hair }] as const),
    ),
  );

  it.each(looks)('paints every layer of %s', (_name, look) => {
    const [start] = SHOWCASE_NODES;
    if (!start) throw new Error('no start node');
    const figure = deckFigure(start, 40);
    if (figure.kind !== 'seated') throw new Error('the deck rider sits');
    const ctx = { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn() };
    const painted: string[] = [];
    const arts = riderArt(look);
    const traced = Object.fromEntries(
      Object.entries(arts).map(([name, art]) => [
        name,
        {
          ...art,
          paint: (): void => {
            painted.push(name);
            expect(recordPaint(art.paint).length).toBeGreaterThan(0);
          },
        },
      ]),
    ) as unknown as typeof arts;
    paintFigure(ctx as unknown as CanvasRenderingContext2D, figure.parts, (p) => p, riderRadius(40), traced);
    expect(painted).toEqual(['hair', 'arm2', 'leg', 'torso', 'arm', 'head']);
    expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
  });
});
