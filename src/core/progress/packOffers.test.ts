import { describe, expect, it } from 'vitest';
import type { WorldDef } from '../levels';
import { addPack, keysAvailable } from './keys';
import { ownsSkin, skinKey, visibleSkins, type LookCatalogue } from './look';
import { packOffers, type BlockReason, type OfferedPackId, type PackOffer } from './packOffers';
import { freshProgress, type Progress } from './schema';

const KEYABLE = ['cap', 'hoodie', 'ponytail', 'hat', 'emo', 'bald'];
const catalogue: LookCatalogue = {
  hairColours: ['brown'],
  skins: [
    { id: 'none', slot: 'head', free: true },
    ...KEYABLE.map((id) => ({ id, slot: 'head' as const, key: true })),
    { id: 'crown', slot: 'head' },
    { id: 'pompom', slot: 'head', key: true },
  ],
};

const rewardLevel = (id: string): WorldDef['levels'][number] =>
  ({ id: `l-${id}`, reward: { kind: 'skin', id, when: 'complete' } }) as unknown as WorldDef['levels'][number];
const worlds = [{ id: 'w1', levels: [...KEYABLE, 'crown'].map(rewardLevel) }] as unknown as readonly WorldDef[];

const key = (...ids: string[]): string[] => ids.map(skinKey);
const state = (patch: Partial<Progress>): Progress => ({ ...freshProgress(), ...patch });
const offered = (progress: Progress): Record<OfferedPackId, PackOffer['state'] | BlockReason> => {
  const { offers } = packOffers(progress, catalogue, worlds);
  const show = (o: PackOffer): PackOffer['state'] | BlockReason => (o.state === 'blocked' ? o.reason : o.state);
  return { keys_1: show(offers.keys_1), keys_3: show(offers.keys_3), keys_all: show(offers.keys_all) };
};
const A = 'available';

describe('packOffers table', () => {
  it('1: a fresh game offers everything', () => {
    expect(packOffers(freshProgress(), catalogue, worlds).itemsLeft).toBe(6);
    expect(offered(freshProgress())).toEqual({ keys_1: A, keys_3: A, keys_all: A });
  });

  it('2: keys_1 bought and unused', () => {
    const p = state({ packs: ['keys_1'] });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(6);
    expect(offered(p)).toEqual({ keys_1: 'owned', keys_3: A, keys_all: A });
  });

  it('3: keys_1 and keys_3 bought and unused', () => {
    expect(offered(state({ packs: ['keys_1', 'keys_3'] }))).toEqual({
      keys_1: 'owned',
      keys_3: 'owned',
      keys_all: A,
    });
  });

  it('4: keys_3 fully spent', () => {
    const p = state({ packs: ['keys_3'], keyUnlocked: key('cap', 'hoodie', 'emo') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(3);
    expect(offered(p)).toEqual({ keys_1: A, keys_3: 'owned', keys_all: A });
  });

  it('5: keys_3 with one spent', () => {
    const p = state({ packs: ['keys_3'], keyUnlocked: key('cap') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(5);
    expect(offered(p)).toEqual({ keys_1: A, keys_3: 'owned', keys_all: A });
  });

  it('6: four things earned leave room for one key, not three', () => {
    const p = state({ rewards: key('cap', 'hoodie', 'emo', 'bald') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(2);
    expect(offered(p)).toEqual({ keys_1: A, keys_3: 'tooFew', keys_all: A });
  });

  it('7: five things earned', () => {
    const p = state({ rewards: key('cap', 'hoodie', 'emo', 'bald', 'hat') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(1);
    expect(offered(p)).toEqual({ keys_1: A, keys_3: 'tooFew', keys_all: A });
  });

  it('8: everything earned', () => {
    const p = state({ rewards: key(...KEYABLE) });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(0);
    expect(offered(p)).toEqual({ keys_1: 'none', keys_3: 'none', keys_all: 'none' });
  });

  it('9: keys_3 refunded after two were used', () => {
    const p = state({ keyUnlocked: key('cap', 'hoodie') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(4);
    expect(offered(p)).toEqual({ keys_1: 'refunded', keys_3: 'refunded', keys_all: A });
  });

  it('10: keys_1 refunded after it was used', () => {
    const p = state({ keyUnlocked: key('cap') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(5);
    expect(offered(p)).toEqual({ keys_1: 'refunded', keys_3: 'refunded', keys_all: A });
  });

  it('11: earning the very thing the key opened lifts the block', () => {
    const p = state({ keyUnlocked: key('cap'), rewards: key('cap') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(5);
    expect(offered(p)).toEqual({ keys_1: A, keys_3: A, keys_all: A });
  });

  it('11b: earning another thing keeps the block', () => {
    const p = state({ keyUnlocked: key('cap'), rewards: key('hoodie') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(4);
    expect(offered(p)).toEqual({ keys_1: 'refunded', keys_3: 'refunded', keys_all: A });
  });

  it('12: more keys than things left', () => {
    const p = state({ packs: ['keys_1', 'keys_3'], rewards: key('cap', 'hoodie', 'emo', 'bald') });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(2);
    expect(offered(p)).toEqual({ keys_1: 'owned', keys_3: 'owned', keys_all: 'covered' });
  });

  it('13: keys_all owner has nothing left to sell', () => {
    const p = state({ packs: ['keys_all'] });
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(0);
    expect(offered(p)).toEqual({ keys_1: 'none', keys_3: 'none', keys_all: 'owned' });
  });
});

describe('packOffers reasons', () => {
  it('says covered when keys already reach every remaining thing', () => {
    const p = state({ packs: ['keys_3'], rewards: key('cap', 'hoodie', 'emo') });
    expect(offered(p)).toEqual({ keys_1: 'covered', keys_3: 'owned', keys_all: 'covered' });
  });

  it('says none, not refunded, when nothing is left even though keys were refunded', () => {
    expect(offered(state({ keyUnlocked: key(...KEYABLE) })).keys_1).toBe('none');
  });

  it('refuses a refunded pack that was never bought as well', () => {
    expect(offered(state({ packs: ['keys_1'], keyUnlocked: key('cap', 'hoodie') })).keys_3).toBe('refunded');
  });

  it('does not count a hidden thing of a world that is not in the game', () => {
    expect(visibleSkins(catalogue, worlds).some((s) => s.id === 'pompom')).toBe(false);
    expect(packOffers(freshProgress(), catalogue, worlds).itemsLeft).toBe(6);
  });

  it('does not count a trophy or a free thing', () => {
    const p = state({ rewards: key(...KEYABLE) });
    expect(ownsSkin(p, catalogue, 'crown')).toBe(false);
    expect(packOffers(p, catalogue, worlds).itemsLeft).toBe(0);
  });
});

describe('packOffers property', () => {
  const seeded = (seed: number): (() => number) => {
    let s = seed;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  };
  const subset = (rand: () => number, ids: readonly string[]): string[] => ids.filter(() => rand() < 0.4);

  it('every offered pack delivers what it promises and never more than there is to unlock', () => {
    const rand = seeded(7);
    let checked = 0;
    for (let i = 0; i < 4000; i++) {
      const progress = state({
        packs: subset(rand, ['keys_1', 'keys_3', 'keys_all']),
        rewards: key(...subset(rand, [...KEYABLE, 'crown'])),
        keyUnlocked: key(...subset(rand, KEYABLE)),
      });
      const { offers, itemsLeft } = packOffers(progress, catalogue, worlds);
      const before = keysAvailable(progress);
      for (const [id, n] of [
        ['keys_1', 1],
        ['keys_3', 3],
      ] as const) {
        if (offers[id].state !== 'available') continue;
        const after = addPack(progress, id);
        expect(keysAvailable(after)).toBe(before + n);
        expect(keysAvailable(after)).toBeLessThanOrEqual(itemsLeft);
        checked++;
      }
      if (offers.keys_all.state === 'available') {
        const after = addPack(progress, 'keys_all');
        expect(KEYABLE.every((id) => ownsSkin(after, catalogue, id))).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
