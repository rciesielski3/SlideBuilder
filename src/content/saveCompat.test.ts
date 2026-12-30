import { describe, expect, it } from 'vitest';
import {
  isLevelUnlocked,
  isWorldUnlocked,
  keysAvailable,
  loadProgress,
  nextLevel,
  ownsSkin,
  packOffers,
  recordResult,
  resolveLook,
  visibleSkins,
  type Progress,
  type WorldDef,
} from '../core';
import { CATALOGUE } from './skins';
import { WORLDS } from './worlds';

// saves as 1.2.x wrote them, with the rewards its levels gave: cap, hoodie, ponytail, crown on the playground and
// emo, explorer-hat, bald, explorer-jacket in the park
const STORED = (levels: Record<string, number>, rest: Record<string, unknown>): unknown => ({
  schemaVersion: 2,
  levels: Object.fromEntries(Object.entries(levels).map(([id, stars]) => [id, { stars, bestScore: 500, attempts: 2 }])),
  rewards: [],
  look: {},
  keyUnlocked: [],
  packs: [],
  ...rest,
});

const ids = (world: string, count = 10): string[] =>
  Array.from({ length: count }, (_, i) => `${world}-l${String(i + 1).padStart(2, '0')}`);
const threeStars = (list: readonly string[]): Record<string, number> => Object.fromEntries(list.map((id) => [id, 3]));

const ALL_OLD = [
  'skin:cap',
  'skin:hoodie',
  'skin:ponytail',
  'skin:crown',
  'skin:emo',
  'skin:explorer-hat',
  'skin:bald',
  'skin:explorer-jacket',
];

const load = (raw: unknown): Progress => {
  const { progress, status } = loadProgress(raw);
  expect(status).toBe('ok');
  return progress;
};

const unchanged = (before: Progress, worlds: readonly WorldDef[] = WORLDS): void => {
  for (const key of before.rewards) {
    expect(ownsSkin(before, CATALOGUE, key.replace('skin:', '')), key).toBe(true);
  }
  expect(resolveLook(before, CATALOGUE, worlds)).toMatchObject(
    Object.fromEntries(Object.entries(before.look).filter(([slot]) => slot !== 'hairColor')),
  );
};

describe('a 1.2.x player with 60 stars', () => {
  const save = STORED(threeStars([...ids('w1'), ...ids('w2')]), {
    rewards: ALL_OLD,
    look: { head: 'crown', top: 'explorer-jacket', hair: 'bald', hairColor: 'red' },
    packs: ['keys_1'],
  });

  it('keeps every earned thing, the worn look and the key pack after the update', () => {
    const p = load(save);
    expect(p.rewards).toEqual(ALL_OLD);
    expect(p.packs).toEqual(['keys_1']);
    expect(keysAvailable(p)).toBe(1);
    unchanged(p);
    expect(resolveLook(p, CATALOGUE, WORLDS)).toEqual({
      head: 'crown',
      top: 'explorer-jacket',
      hair: 'bald',
      hairColor: 'red',
    });
  });

  it('gets nothing a second time and loses nothing when replaying the levels whose rewards moved', () => {
    const p = load(save);
    for (const world of WORLDS.slice(0, 2)) {
      for (const level of world.levels) {
        const again = recordResult(p, level, 3, 999);
        expect(again.newRewards, level.id).toEqual([]);
        expect(again.progress.rewards, level.id).toEqual(ALL_OLD);
      }
    }
  });

  it('has winter open and earns its first thing there without touching the look', () => {
    const p = load(save);
    expect(isWorldUnlocked(WORLDS, 'w3', p)).toBe(true);
    const [level] = WORLDS.find((w) => w.id === 'w3')?.levels.slice(2) ?? [];
    if (!level) throw new Error('no winter level');
    const result = recordResult(p, level, 1, 100);
    expect(result.newRewards.map((r) => r.id)).toEqual(['pompom-hat']);
    expect(result.progress.rewards).toEqual([...ALL_OLD, 'skin:pompom-hat']);
    expect(result.progress.look).toEqual(p.look);
  });
});

describe('a 1.2.x player midway through the park', () => {
  const played = [...ids('w1'), 'w2-l01', 'w2-l02', 'w2-l03', 'w2-l04', 'w2-l05', 'w2-l06'];
  const save = STORED(threeStars(played), {
    rewards: ['skin:cap', 'skin:hoodie', 'skin:ponytail', 'skin:crown', 'skin:emo', 'skin:explorer-hat'],
    look: { head: 'explorer-hat', hair: 'emo' },
  });

  it('keeps what was earned under the old levels and wears it', () => {
    const p = load(save);
    expect(p.rewards).toHaveLength(6);
    unchanged(p);
    expect(resolveLook(p, CATALOGUE, WORLDS)).toMatchObject({ head: 'explorer-hat', hair: 'emo' });
    expect(ownsSkin(p, CATALOGUE, 'bald')).toBe(false);
    expect(ownsSkin(p, CATALOGUE, 'explorer-jacket')).toBe(false);
  });

  it('still earns the rest where the levels now are, and none of them twice', () => {
    const p = load(save);
    const park = WORLDS[1]?.levels ?? [];
    const l4 = park[3];
    const l8 = park[7];
    if (!l4 || !l8) throw new Error('no park levels');
    expect(recordResult(p, l4, 3, 900).newRewards).toEqual([]);
    expect(recordResult(p, l8, 1, 900).newRewards).toEqual([]);
    const winter = WORLDS[2]?.levels ?? [];
    const bald = winter[7];
    if (!bald) throw new Error('no winter level');
    expect(recordResult(p, bald, 1, 900).newRewards.map((r) => r.id)).toEqual(['bald']);
  });

  it('keeps the unlock of the levels it had reached', () => {
    const p = load(save);
    expect(isLevelUnlocked(WORLDS, 'w2', 6, p)).toBe(true);
    expect(isLevelUnlocked(WORLDS, 'w2', 7, p)).toBe(false);
    expect(isWorldUnlocked(WORLDS, 'w3', p)).toBe(true);
  });
});

describe('a 1.2.x player who reached the park without the playground reward that moved', () => {
  it('keeps everything and gets the ponytail by replaying the park level that now gives it', () => {
    const p = load(
      STORED(threeStars([...ids('w1', 5), 'w2-l01', 'w2-l02', 'w2-l03', 'w2-l04']), {
        rewards: ['skin:cap', 'skin:hoodie'],
      }),
    );
    expect(ownsSkin(p, CATALOGUE, 'ponytail')).toBe(false);
    const level = WORLDS[1]?.levels[3];
    if (!level) throw new Error('no park level');
    const result = recordResult(p, level, 3, 900);
    expect(result.newRewards.map((r) => r.id)).toEqual(['ponytail']);
    expect(result.progress.rewards).toEqual(['skin:cap', 'skin:hoodie', 'skin:ponytail']);
  });
});

describe('a 1.2.x player with key packs', () => {
  it('gets a key back when it earns a thing it opened with a key, and spends none twice', () => {
    const p = load(
      STORED(threeStars(ids('w1')), { rewards: ['skin:cap'], keyUnlocked: ['skin:emo'], packs: ['keys_1'] }),
    );
    expect(keysAvailable(p)).toBe(0);
    const level = WORLDS[2]?.levels[5];
    if (!level) throw new Error('no winter level');
    const earned = recordResult(p, level, 1, 800).progress;
    expect(ownsSkin(earned, CATALOGUE, 'emo')).toBe(true);
    expect(keysAvailable(earned)).toBe(1);
    expect(recordResult(earned, level, 3, 900).progress.rewards).toEqual(earned.rewards);
  });

  it('keeps the keys spent on things it has not earned and the keys it has left', () => {
    const p = load(
      STORED(threeStars(ids('w1')), {
        rewards: ['skin:cap', 'skin:hoodie', 'skin:ponytail', 'skin:crown'],
        keyUnlocked: ['skin:emo', 'skin:bald'],
        packs: ['keys_3'],
        look: { hair: 'bald' },
      }),
    );
    expect(p.keyUnlocked).toEqual(['skin:emo', 'skin:bald']);
    expect(p.packs).toEqual(['keys_3']);
    expect(keysAvailable(p)).toBe(1);
    expect(ownsSkin(p, CATALOGUE, 'emo')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'bald')).toBe(true);
    expect(resolveLook(p, CATALOGUE, WORLDS).hair).toBe('bald');
    expect(packOffers(p, CATALOGUE, WORLDS).offers.keys_3.state).toBe('owned');
  });

  it('owns every thing keys open, winter included, with keys_all and no extra payment', () => {
    const p = load(
      STORED(threeStars(ids('w1')), {
        rewards: ['skin:cap', 'skin:crown'],
        packs: ['keys_all'],
        look: { head: 'cap', hair: 'emo' },
      }),
    );
    const keyable = CATALOGUE.skins.filter((s) => s.key === true).map((s) => s.id);
    expect(keyable).toHaveLength(11);
    for (const id of keyable) expect(ownsSkin(p, CATALOGUE, id), id).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'pompom-hat')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'ski-jacket')).toBe(false);
    expect(resolveLook(p, CATALOGUE, WORLDS)).toMatchObject({ head: 'cap', hair: 'emo' });
    const worn = { ...p, look: { head: 'pompom-hat' } };
    expect(resolveLook(worn, CATALOGUE, WORLDS).head).toBe('pompom-hat');
  });
});

describe('the key shop after the playground and the park', () => {
  const finished = (worlds: readonly WorldDef[]): Progress =>
    worlds
      .slice(0, 2)
      .flatMap((w) => w.levels)
      .reduce((progress, level) => recordResult(progress, level, 3, 900).progress, load(STORED({}, {})));

  it('shows every key thing and every trophy that a loaded world gives, and hides the mine things', () => {
    const visible = visibleSkins(CATALOGUE, WORLDS);
    expect(visible).toHaveLength(CATALOGUE.skins.length - 3);
    expect(visible.filter((s) => s.key === true)).toHaveLength(9);
    expect(visible.filter((s) => s.key !== true && s.free !== true)).toHaveLength(4);
  });

  it('still sells keys_3 to a player without keys until winter has given its things', () => {
    const p = finished(WORLDS);
    expect(p.rewards).toEqual([
      'skin:cap',
      'skin:hoodie',
      'skin:crown',
      'skin:ponytail',
      'skin:explorer-hat',
      'skin:explorer-jacket',
    ]);
    const before = packOffers(p, CATALOGUE, WORLDS);
    expect(before.itemsLeft).toBe(5);
    expect(before.offers.keys_3.state).toBe('available');
    expect(before.offers.keys_all.state).toBe('available');
    const winter = WORLDS[2]?.levels ?? [];
    const earned = winter.reduce((progress, level) => recordResult(progress, level, 1, 700).progress, p);
    const after = packOffers(earned, CATALOGUE, WORLDS);
    expect(after.offers.keys_3).toEqual({ state: 'blocked', reason: 'tooFew' });
    expect(after.offers.keys_1.state).toBe('available');
  });

  it('gives the owner of keys_all the first winter thing without a payment', () => {
    const p = { ...finished(WORLDS), packs: ['keys_all'] };
    expect(ownsSkin(p, CATALOGUE, 'pompom-hat')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'emo')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'ski-jacket')).toBe(false);
  });
});

describe('opening winter', () => {
  const park = threeStars(ids('w2'));

  it.each([
    [35, false],
    [36, true],
  ])('opens it with %i of the 60 stars of the first two worlds: %s', (stars, open) => {
    const all = [...ids('w1'), ...ids('w2')];
    const levels = Object.fromEntries(all.map((id, i) => [id, Math.max(0, Math.min(3, stars - i * 3))]));
    expect(isWorldUnlocked(WORLDS, 'w3', load(STORED(levels, {})))).toBe(open);
  });

  it('leads the Next button of the last park level to the first level of winter', () => {
    const p = load(STORED({ ...threeStars(ids('w1')), ...park }, {}));
    expect(nextLevel(WORLDS, { worldId: 'w2', levelIndex: 9 }, p)).toBeUndefined();
    expect(isLevelUnlocked(WORLDS, 'w3', 0, p)).toBe(true);
    expect(isLevelUnlocked(WORLDS, 'w3', 1, p)).toBe(false);
  });
});

describe('a 1.3.1 player with the winter played', () => {
  const rewards = [...ALL_OLD, 'skin:pompom-hat', 'skin:ski-jacket'];
  const save = STORED(threeStars([...ids('w1'), ...ids('w2'), ...ids('w3')]), {
    rewards,
    look: { head: 'pompom-hat', top: 'explorer-jacket', hair: 'bald', hairColor: 'red' },
    keyUnlocked: ['skin:emo'],
    packs: ['keys_all'],
  });

  it('loses no star, thing, look or key', () => {
    const p = load(save);
    expect(Object.keys(p.levels)).toHaveLength(30);
    expect(Object.values(p.levels).every((level) => level.stars === 3)).toBe(true);
    expect(p.rewards).toEqual(rewards);
    expect(p.keyUnlocked).toEqual(['skin:emo']);
    expect(p.packs).toEqual(['keys_all']);
    expect(resolveLook(p, CATALOGUE, WORLDS)).toEqual({
      head: 'pompom-hat',
      top: 'explorer-jacket',
      hair: 'bald',
      hairColor: 'red',
    });
    unchanged(p);
  });

  it('has the rainbow open with keys_all owning the two key things of it but not the top hat', () => {
    const p = load(save);
    expect(isWorldUnlocked(WORLDS, 'w4', p)).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'propeller-cap')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'hawaiian-shirt')).toBe(true);
    expect(ownsSkin(p, CATALOGUE, 'top-hat')).toBe(false);
  });

  it('has the first level of the rainbow open and the second one closed', () => {
    const p = load(save);
    expect(nextLevel(WORLDS, { worldId: 'w3', levelIndex: 9 }, p)).toBeUndefined();
    expect(isLevelUnlocked(WORLDS, 'w4', 0, p)).toBe(true);
    expect(isLevelUnlocked(WORLDS, 'w4', 1, p)).toBe(false);
  });
});
