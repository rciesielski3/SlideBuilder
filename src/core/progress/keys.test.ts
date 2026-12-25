import { describe, expect, it } from 'vitest';
import { rewardKey } from './recordResult';
import {
  addPack,
  hasProgressToReset,
  isOwned,
  keysAvailable,
  replaceKnownPacks,
  resetProgress,
  samePacks,
  unlockWithKey,
} from './keys';
import { freshProgress, type Progress } from './schema';

const keyable = ['skin:cap', 'skin:scarf'];
const withState = (patch: Partial<Progress>): Progress => ({ ...freshProgress(), ...patch });

describe('keysAvailable', () => {
  it('is zero without packs', () => {
    expect(keysAvailable(freshProgress())).toBe(0);
  });

  it('sums owned known packs and ignores unknown ids and keys_all', () => {
    expect(keysAvailable(withState({ packs: ['keys_1', 'keys_3', 'keys_all', 'keys_99'] }))).toBe(4);
  });

  it('subtracts items unlocked with a key', () => {
    expect(keysAvailable(withState({ packs: ['keys_3'], keyUnlocked: ['skin:cap'] }))).toBe(2);
  });

  it('gives the key back when the item is later earned by a level', () => {
    const p = withState({ packs: ['keys_3'], keyUnlocked: ['skin:cap'], rewards: ['skin:cap'] });
    expect(keysAvailable(p)).toBe(3);
  });

  it('does not mutate the progress it reads', () => {
    const p = withState({ packs: ['keys_3'], keyUnlocked: ['skin:cap'], rewards: ['skin:cap'] });
    const copy = JSON.parse(JSON.stringify(p)) as typeof p;
    keysAvailable(p);
    expect(p).toEqual(copy);
  });

  it('never goes negative', () => {
    expect(keysAvailable(withState({ keyUnlocked: ['skin:cap'] }))).toBe(0);
  });
});

describe('keysAvailable with repeated or odd entries', () => {
  it('counts a pack and a spent item once however often they are listed', () => {
    const progress: Progress = {
      ...freshProgress(),
      packs: ['keys_3', 'keys_3'],
      keyUnlocked: ['skin:cap', 'skin:cap'],
    };
    expect(keysAvailable(progress)).toBe(2);
  });

  it('ignores pack ids that are inherited object keys', () => {
    expect(keysAvailable({ ...freshProgress(), packs: ['constructor', '__proto__', 'keys_1'] })).toBe(1);
  });
});

describe('reward keys', () => {
  const cap = rewardKey({ kind: 'skin', id: 'cap', when: 'complete' });

  it('unlocks and gives back the key for an item named by its rewardKey', () => {
    const unlocked = unlockWithKey({ ...freshProgress(), packs: ['keys_1'] }, cap, [cap]);
    expect(unlocked?.keyUnlocked).toEqual(['skin:cap']);
    expect(unlocked && keysAvailable(unlocked)).toBe(0);
    expect(unlocked && keysAvailable({ ...unlocked, rewards: [cap] })).toBe(1);
  });

  it('does not match a bare skin id from skins.json', () => {
    expect(unlockWithKey({ ...freshProgress(), packs: ['keys_1'] }, 'cap', [cap])).toBeUndefined();
  });
});

describe('isOwned', () => {
  it('owns rewards and key-unlocked items', () => {
    expect(isOwned(withState({ rewards: ['skin:cap'] }), 'skin:cap', keyable)).toBe(true);
    expect(isOwned(withState({ keyUnlocked: ['skin:scarf'] }), 'skin:scarf', keyable)).toBe(true);
    expect(isOwned(freshProgress(), 'skin:cap', keyable)).toBe(false);
  });

  it('keys_all owns every keyable item but not trophies', () => {
    const p = withState({ packs: ['keys_all'] });
    expect(isOwned(p, 'skin:cap', keyable)).toBe(true);
    expect(isOwned(p, 'skin:scarf', keyable)).toBe(true);
    expect(isOwned(p, 'skin:trophy', keyable)).toBe(false);
  });
});

describe('unlockWithKey', () => {
  const funded = withState({ packs: ['keys_1'] });

  it('spends one key on a keyable item', () => {
    const r = unlockWithKey(funded, 'skin:cap', keyable);
    expect(r?.keyUnlocked).toEqual(['skin:cap']);
    expect(r && keysAvailable(r)).toBe(0);
  });

  it('refuses a trophy that is not key-unlockable', () => {
    expect(unlockWithKey(funded, 'skin:trophy', keyable)).toBeUndefined();
  });

  it('refuses an already owned item', () => {
    expect(unlockWithKey({ ...funded, rewards: ['skin:cap'] }, 'skin:cap', keyable)).toBeUndefined();
    expect(unlockWithKey({ ...funded, packs: ['keys_1', 'keys_all'] }, 'skin:cap', keyable)).toBeUndefined();
  });

  it('refuses when no keys are left', () => {
    expect(unlockWithKey(freshProgress(), 'skin:cap', keyable)).toBeUndefined();
    const spent = unlockWithKey(funded, 'skin:cap', keyable);
    expect(spent && unlockWithKey(spent, 'skin:scarf', keyable)).toBeUndefined();
  });
});

describe('resetProgress', () => {
  it('clears levels, rewards and look but keeps purchases and key unlocks', () => {
    const p: Progress = {
      ...freshProgress(),
      levels: { a: { stars: 3, bestScore: 1, attempts: 1 } },
      rewards: ['skin:cap'],
      look: { hat: 'skin:cap' },
      keyUnlocked: ['skin:scarf'],
      packs: ['keys_1'],
    };
    expect(resetProgress(p)).toEqual({
      ...freshProgress(),
      keyUnlocked: ['skin:scarf'],
      packs: ['keys_1'],
    });
  });

  it('is a no-op on fresh progress', () => {
    expect(resetProgress(freshProgress())).toEqual(freshProgress());
  });

  it('keeps the returned key available when the reward that returned it is cleared', () => {
    const p = withState({ packs: ['keys_1'], keyUnlocked: ['skin:cap'], rewards: ['skin:cap'] });
    expect(keysAvailable(p)).toBe(1);
    const r = resetProgress(p);
    expect(r.rewards).toEqual([]);
    expect(keysAvailable(r)).toBe(1);
    expect(isOwned(r, 'skin:cap', keyable)).toBe(false);
  });

  it('does not count a key as spent on an item that was earned by a level before the reset', () => {
    const funded = unlockWithKey(withState({ packs: ['keys_1'] }), 'skin:cap', keyable);
    const earned = funded && { ...funded, rewards: ['skin:cap'] };
    const onScarf = earned && unlockWithKey(earned, 'skin:scarf', keyable);
    const reset = onScarf && resetProgress(onScarf);
    expect(reset && keysAvailable(addPack(reset, 'keys_3'))).toBe(3);
    expect(reset && isOwned(reset, 'skin:cap', keyable)).toBe(false);
    expect(reset && isOwned(reset, 'skin:scarf', keyable)).toBe(true);
  });

  it('does not mutate its input', () => {
    const p = withState({ rewards: ['a'], packs: ['keys_1'], keyUnlocked: ['b'] });
    const copy = JSON.parse(JSON.stringify(p)) as typeof p;
    resetProgress(p);
    expect(p).toEqual(copy);
  });
});

describe('a refunded pack with a key-unlocked item', () => {
  const refunded = withState({ keyUnlocked: ['skin:cap'] });

  it('stops counting the debt once a level earns that same item', () => {
    expect(keysAvailable(addPack({ ...refunded, rewards: ['skin:cap'] }, 'keys_1'))).toBe(1);
  });

  it('keeps the debt when a level earns a different item', () => {
    expect(keysAvailable(addPack({ ...refunded, rewards: ['skin:scarf'] }, 'keys_1'))).toBe(0);
  });
});

describe('addPack', () => {
  it('adds a bought pack once and touches nothing else', () => {
    const p = withState({ rewards: ['skin:cap'], keyUnlocked: ['skin:scarf'] });
    const once = addPack(p, 'keys_3');
    expect(once).toEqual({ ...p, packs: ['keys_3'] });
    expect(addPack(once, 'keys_3')).toEqual(once);
    expect(p.packs).toEqual([]);
  });
});

describe('replaceKnownPacks', () => {
  it('replaces the known packs with the owned ones and keeps ids it does not know', () => {
    const p = withState({ packs: ['keys_1', 'keys_99', 'keys_all'], keyUnlocked: ['skin:cap'] });
    expect(replaceKnownPacks(p, ['keys_3', 'keys_3', 'other'])).toEqual({ ...p, packs: ['keys_99', 'keys_3'] });
  });

  it('keeps a key-unlocked item owned and leaves no keys after a refund', () => {
    const p = replaceKnownPacks(withState({ packs: ['keys_3'], keyUnlocked: ['skin:cap'] }), []);
    expect(p.packs).toEqual([]);
    expect(keysAvailable(p)).toBe(0);
    expect(isOwned(p, 'skin:cap', keyable)).toBe(true);
  });
});

describe('hasProgressToReset', () => {
  it('is false for a fresh start, for purchases and for a chosen look alone', () => {
    expect(hasProgressToReset(freshProgress())).toBe(false);
    expect(hasProgressToReset({ ...freshProgress(), packs: ['keys_1'], keyUnlocked: ['skin:cap'] })).toBe(false);
    expect(hasProgressToReset({ ...freshProgress(), look: { head: 'cap', hairColor: 'red' } })).toBe(false);
  });

  it.each([
    ['a played level', { levels: { t1: { stars: 1 as const, bestScore: 1, attempts: 1 } } }],
    ['an earned reward', { rewards: ['skin:cap'] }],
  ])('is true with %s', (_name, change) => {
    expect(hasProgressToReset({ ...freshProgress(), ...change })).toBe(true);
  });
});

describe('isOwned with free things', () => {
  it('counts a free thing as owned without a reward and leaves the others alone', () => {
    expect(isOwned(freshProgress(), 'skin:helmet', [], ['skin:helmet'])).toBe(true);
    expect(isOwned(freshProgress(), 'skin:cap', ['skin:cap'], ['skin:helmet'])).toBe(false);
  });
});

describe('samePacks', () => {
  it('compares the packs in order and nothing else', () => {
    const a = withState({ packs: ['keys_1', 'keys_3'], rewards: ['skin:cap'] });
    expect(samePacks(a, withState({ packs: ['keys_1', 'keys_3'] }))).toBe(true);
    expect(samePacks(a, withState({ packs: ['keys_3', 'keys_1'] }))).toBe(false);
    expect(samePacks(a, withState({ packs: ['keys_1'] }))).toBe(false);
    expect(samePacks(freshProgress(), freshProgress())).toBe(true);
  });
});
