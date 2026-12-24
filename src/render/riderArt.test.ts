import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOK_SLOTS, type Look } from '../core';
import { HAIR_COLOURS, SKINS } from '../content/skins';
import today from './lookArt/todayRider.fixture.json';
import { recordPaint } from './lookArt/recordingContext';
import { lookPictures, riderArt, RIDER_ART, type ArtName } from './riderArt';

const NAMES = ['arm2', 'leg', 'torso', 'arm', 'head', 'headSurprised', 'standing'] as const;

const drawn = (look: Look, name: ArtName): ReturnType<typeof recordPaint> => recordPaint(riderArt(look)[name].paint);

const wearing = (change: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...change });

const items = (): (readonly [string, 'head' | 'top' | 'hair'])[] => SKINS.map((k) => [k.id, k.slot] as const);

const SLOT_KEY = { head: 'head', top: 'top', hair: 'hair' } as const;

describe('the rider with the default look', () => {
  it.each(NAMES)('is drawn exactly as 1.0.0 drew its %s', (name) => {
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

  it('does not draw the pattern of a top on the seated rider', () => {
    for (const top of ['striped-tee', 'hoodie', 'explorer-jacket']) {
      expect(drawn(wearing({ top }), 'torso')).toHaveLength(drawn(DEFAULT_LOOK, 'torso').length);
    }
  });

  it('draws the hair colour into every hairdo with hair on the head', () => {
    for (const hair of ['short', 'long', 'ponytail', 'emo']) {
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
    for (const head of ['helmet', 'cap', 'explorer-hat', 'pompom-hat']) {
      expect(behind(head, 'long'), head).toContain(TUCKED);
      expect(behind(head, 'long'), head).not.toContain(BACK);
    }
    for (const head of ['none', 'crown']) {
      expect(behind(head, 'long'), head).toContain(BACK);
      expect(behind(head, 'long'), head).not.toContain(TUCKED);
    }
  });

  it('gives only the hair that hangs below the chin a layer of its own, and the cards still show all of it', () => {
    for (const hair of ['short', 'emo', 'bald']) expect(riderArt(wearing({ hair })).hair, hair).toBeUndefined();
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
    for (const head of ['helmet', 'cap', 'crown', 'none', 'pompom-hat']) {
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
    for (const head of ['none', 'helmet', 'cap', 'explorer-hat', 'pompom-hat', 'crown']) {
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
    const raised = recordPaint(RIDER_ART.standing.paint).map(([, path]) => path);
    expect(raised.some((path) => path.includes('Q120 108 134 34'))).toBe(true);
    for (const picture of ['relaxed', 'top'] as const) {
      const hanging = paths(DEFAULT_LOOK, picture);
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
