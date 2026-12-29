import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOOK,
  equipHairColour,
  equipSkin,
  freshProgress,
  LOOK_SLOTS,
  loadProgress,
  ownsSkin,
  replaceKnownPacks,
  resolveLook,
  skinKey,
  skinSource,
  unlockSkin,
  visibleSkins,
  type Progress,
} from '../core';
import { CATALOGUE, HAIR_COLOURS, SKINS } from './skins';
import { WORLDS } from './worlds';

const NOT_GIVEN = ['propeller-cap', 'hawaiian-shirt', 'top-hat'];

const rewards = WORLDS.flatMap((w) => w.levels.flatMap((l) => (l.reward?.kind === 'skin' ? [l.reward] : [])));

// the save as 1.0.0 writes it: two worlds played, rewards earned, no look
const SAVE_1_0_0 = {
  schemaVersion: 2,
  levels: {
    'w1-l01': { stars: 3, bestScore: 480, attempts: 4 },
    'w1-l03': { stars: 2, bestScore: 300, attempts: 3 },
    'w1-l10': { stars: 3, bestScore: 900, attempts: 9 },
  },
  rewards: ['skin:cap', 'skin:crown'],
  look: {},
  keyUnlocked: ['skin:hoodie'],
  packs: ['keys_1'],
};

const loaded = (): Progress => loadProgress(SAVE_1_0_0).progress;

describe('skins.json', () => {
  it('names every thing in both languages with a known slot and one id each', () => {
    expect(new Set(SKINS.map((s) => s.id)).size).toBe(SKINS.length);
    for (const s of SKINS) {
      expect(LOOK_SLOTS).toContain(s.slot);
      expect(s.name.pl).not.toBe('');
      expect(s.name.en).not.toBe('');
    }
    for (const c of HAIR_COLOURS) expect(c.hex).toBeGreaterThanOrEqual(0);
  });

  it('has every reward of the worlds as a thing that is not free, with its full key', () => {
    expect(rewards.length).toBeGreaterThan(0);
    for (const r of rewards) {
      const skin = SKINS.find((s) => s.id === r.id);
      expect(skin, r.id).toBeDefined();
      expect(skin?.free, r.id).not.toBe(true);
    }
  });

  it('has the default look, all free', () => {
    for (const slot of LOOK_SLOTS) {
      const skin = SKINS.find((s) => s.id === DEFAULT_LOOK[slot]);
      expect(skin?.slot).toBe(slot);
      expect(skin?.free).toBe(true);
    }
    expect(CATALOGUE.hairColours).toContain(DEFAULT_LOOK.hairColor);
  });

  it('offers a bare head, which is free', () => {
    expect(SKINS.find((s) => s.id === 'none')).toMatchObject({ slot: 'head', free: true });
  });

  it('shows every thing a loaded world gives and hides the ones no world gives yet', () => {
    const visible = visibleSkins(CATALOGUE, WORLDS).map((s) => s.id);
    expect(visible).toEqual(SKINS.filter((s) => !NOT_GIVEN.includes(s.id)).map((s) => s.id));
    for (const id of NOT_GIVEN) expect(visible, id).not.toContain(id);
    expect(visible).toEqual(expect.arrayContaining(['pompom-hat', 'ski-jacket', 'crown', 'explorer-jacket']));
  });

  it('hides a thing no level of the loaded worlds gives', () => {
    const [first, ...rest] = WORLDS;
    const trimmed = first && { ...first, levels: first.levels.map((level) => ({ ...level, reward: undefined })) };
    const visible = visibleSkins(CATALOGUE, trimmed ? [trimmed, ...rest] : []).map((s) => s.id);
    expect(visible).not.toContain('cap');
    expect(visible).toContain('helmet');
  });
});

describe('a save from 1.0.0', () => {
  it('keeps the stars and the rewards and loads without a change of schema', () => {
    const { progress, status } = loadProgress(SAVE_1_0_0);
    expect(status).toBe('ok');
    expect(progress.levels).toEqual(SAVE_1_0_0.levels);
    expect(progress.rewards).toEqual(SAVE_1_0_0.rewards);
    expect(progress.keyUnlocked).toEqual(SAVE_1_0_0.keyUnlocked);
    expect(progress.packs).toEqual(SAVE_1_0_0.packs);
  });

  it('shows the same rider as before with an empty look', () => {
    expect(resolveLook(loaded(), CATALOGUE, WORLDS)).toEqual({
      head: 'helmet',
      top: 'tshirt',
      hair: 'short',
      hairColor: 'brown',
    });
    expect(resolveLook(freshProgress(), CATALOGUE, WORLDS)).toEqual(DEFAULT_LOOK);
  });

  it('owns the free things, the earned rewards and the key unlocks, and nothing else', () => {
    const p = loaded();
    for (const id of ['helmet', 'none', 'tshirt', 'striped-tee', 'short', 'long', 'cap', 'crown', 'hoodie']) {
      expect(ownsSkin(p, CATALOGUE, id), id).toBe(true);
    }
    for (const id of ['ponytail', 'emo', 'bald', 'explorer-hat', 'explorer-jacket']) {
      expect(ownsSkin(p, CATALOGUE, id), id).toBe(false);
    }
  });

  it('wears a thing after a tap and leaves the stars and the rewards alone', () => {
    const p = loaded();
    const worn = equipSkin(p, CATALOGUE, WORLDS, 'crown');
    expect(worn?.look).toEqual({ head: 'crown' });
    expect(worn?.levels).toBe(p.levels);
    expect(worn?.rewards).toBe(p.rewards);
    expect(worn && resolveLook(worn, CATALOGUE, WORLDS).head).toBe('crown');
  });
});

describe('equipping', () => {
  const p = loaded();

  it('refuses a thing that is locked, hidden or unknown', () => {
    expect(equipSkin(p, CATALOGUE, WORLDS, 'ponytail')).toBeUndefined();
    expect(equipSkin(p, CATALOGUE, WORLDS, 'pompom-hat')).toBeUndefined();
    expect(equipSkin(freshProgress(), CATALOGUE, [], 'cap')).toBeUndefined();
    expect(equipSkin(p, CATALOGUE, WORLDS, 'nope')).toBeUndefined();
  });

  it('keeps one thing per slot and returns the same progress for the thing already worn', () => {
    const cap = equipSkin(p, CATALOGUE, WORLDS, 'cap');
    const both = cap && equipSkin(cap, CATALOGUE, WORLDS, 'hoodie');
    expect(both?.look).toEqual({ head: 'cap', top: 'hoodie' });
    expect(cap && equipSkin(cap, CATALOGUE, WORLDS, 'cap')).toBe(cap);
  });

  it('saves the hair colour and refuses an unknown one', () => {
    expect(equipHairColour(p, CATALOGUE, 'red')?.look).toEqual({ hairColor: 'red' });
    expect(equipHairColour(p, CATALOGUE, 'green')).toBeUndefined();
  });
});

describe('unlocking with a key', () => {
  const funded: Progress = { ...freshProgress(), packs: ['keys_1'] };

  it('opens a visible thing that keys open and leaves it unworn', () => {
    const opened = unlockSkin(funded, CATALOGUE, WORLDS, 'cap');
    expect(opened && ownsSkin(opened, CATALOGUE, 'cap')).toBe(true);
    expect(opened?.look).toEqual({});
  });

  it.each(['crown', 'explorer-jacket', 'ski-jacket', 'helmet', 'nope'])('refuses %s', (id) => {
    expect(unlockSkin(funded, CATALOGUE, WORLDS, id)).toBeUndefined();
  });

  it('refuses without a key and for a thing that is already owned', () => {
    expect(unlockSkin(freshProgress(), CATALOGUE, WORLDS, 'cap')).toBeUndefined();
    expect(unlockSkin({ ...funded, rewards: [skinKey('cap')] }, CATALOGUE, WORLDS, 'cap')).toBeUndefined();
  });
});

describe('a saved look that cannot be shown', () => {
  it.each([
    ['a thing that is not owned yet', { head: 'pompom-hat' }],
    ['a thing that is not owned', { head: 'emo', hair: 'emo' }],
    ['a thing that is unknown', { top: 'nope' }],
    ['a thing in the wrong slot', { head: 'hoodie' }],
  ])('shows the default for %s and does not touch the save', (_name, look) => {
    const p: Progress = { ...loaded(), look };
    const before = JSON.stringify(p);
    expect(resolveLook(p, CATALOGUE, WORLDS)).toEqual(DEFAULT_LOOK);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('shows the default hair colour for an unknown one', () => {
    expect(resolveLook({ ...loaded(), look: { hairColor: 'green' } }, CATALOGUE, WORLDS).hairColor).toBe('brown');
  });

  it('falls back to the default when keys_all is refunded and keeps the worn thing in the save for a rebuy', () => {
    const worn: Progress = { ...loaded(), rewards: [], keyUnlocked: [], packs: ['keys_all'], look: { hair: 'emo' } };
    expect(resolveLook(worn, CATALOGUE, WORLDS).hair).toBe('emo');
    const refunded = replaceKnownPacks(worn, []);
    expect(refunded.look).toEqual({ hair: 'emo' });
    expect(resolveLook(refunded, CATALOGUE, WORLDS).hair).toBe(DEFAULT_LOOK.hair);
    expect(resolveLook(replaceKnownPacks(refunded, ['keys_all']), CATALOGUE, WORLDS).hair).toBe('emo');
  });

  it('keeps a thing unlocked with a key worn after keys_all is refunded', () => {
    const worn: Progress = {
      ...loaded(),
      rewards: [],
      packs: ['keys_all'],
      keyUnlocked: [skinKey('emo')],
      look: { hair: 'emo' },
    };
    expect(resolveLook(replaceKnownPacks(worn, []), CATALOGUE, WORLDS).hair).toBe('emo');
  });

  it('shows a thing again when it is owned again', () => {
    const p: Progress = { ...loaded(), rewards: [], keyUnlocked: [], look: { head: 'cap' } };
    expect(resolveLook(p, CATALOGUE, WORLDS).head).toBe('helmet');
    expect(resolveLook({ ...p, rewards: [skinKey('cap')] }, CATALOGUE, WORLDS).head).toBe('cap');
  });
});

describe('where a thing comes from', () => {
  it('names the level of every reward and whether it needs three stars', () => {
    for (const reward of rewards) {
      const source = skinSource(WORLDS, reward.id);
      expect(source, reward.id).toBeDefined();
      const world = WORLDS.find((w) => w.id === source?.worldId);
      expect(world?.levels[source?.levelIndex ?? -1]?.reward?.id).toBe(reward.id);
      expect(source?.threeStars).toBe(reward.when === 'threeStars');
    }
  });

  it('knows no source for a free thing or a thing no level gives', () => {
    expect(skinSource(WORLDS, 'helmet')).toBeUndefined();
    expect(skinSource(WORLDS, 'nope')).toBeUndefined();
  });

  it('points at the levels the design names', () => {
    expect(skinSource(WORLDS, 'crown')).toEqual({ worldId: 'w1', levelIndex: 9, threeStars: true });
    expect(skinSource(WORLDS, 'explorer-hat')).toEqual({ worldId: 'w2', levelIndex: 7, threeStars: false });
    expect(skinSource(WORLDS, 'pompom-hat')).toEqual({ worldId: 'w3', levelIndex: 2, threeStars: false });
    expect(skinSource(WORLDS, 'ski-jacket')).toEqual({ worldId: 'w3', levelIndex: 9, threeStars: true });
  });
});
