import { describe, expect, it } from 'vitest';
import {
  equipSkin,
  freshProgress,
  loadProgress,
  ownsSkin,
  packOffers,
  recordResult,
  resolveLook,
  skinKey,
  skinSource,
  unlockSkin,
  visibleSkins,
  type Progress,
} from '../core';
import { MINE_THINGS } from '../render/testFixtures';
import { CATALOGUE } from './skins';
import { WORLDS } from './worlds';

const BEFORE = { ...CATALOGUE, skins: CATALOGUE.skins.filter((s) => !MINE_THINGS.some((id) => id === s.id)) };

const everything = WORLDS.flatMap((w) => w.levels).reduce(
  (progress, level) => recordResult(progress, level, 3, 900).progress,
  freshProgress(),
);

const SAVES: readonly (readonly [string, Progress])[] = [
  ['a fresh save', freshProgress()],
  ['one key', { ...freshProgress(), packs: ['keys_1'] }],
  ['four keys', { ...freshProgress(), packs: ['keys_1', 'keys_3'] }],
  ['a spent key', { ...freshProgress(), packs: ['keys_1'], keyUnlocked: ['skin:cap'], look: { head: 'cap' } }],
  ['all keys', { ...freshProgress(), packs: ['keys_all'], look: { hair: 'emo' } }],
  ['every reward', { ...everything, look: { head: 'top-hat', top: 'ski-jacket', hair: 'long', hairColor: 'red' } }],
];

describe('the mine things before any level gives them', () => {
  it('are in the catalogue but no loaded world has them', () => {
    for (const id of MINE_THINGS) {
      expect(
        CATALOGUE.skins.some((s) => s.id === id),
        id,
      ).toBe(true);
      expect(skinSource(WORLDS, id), id).toBeUndefined();
    }
    expect(visibleSkins(CATALOGUE, WORLDS)).toEqual(visibleSkins(BEFORE, WORLDS));
  });

  it.each(SAVES)('change no pack offer and no count of things left with %s', (_name, progress) => {
    expect(packOffers(progress, CATALOGUE, WORLDS)).toEqual(packOffers(progress, BEFORE, WORLDS));
  });

  it.each(MINE_THINGS)('cannot be opened with a key or worn: %s', (id) => {
    for (const [name, progress] of SAVES) {
      expect(unlockSkin(progress, CATALOGUE, WORLDS, id), name).toBeUndefined();
      expect(equipSkin(progress, CATALOGUE, WORLDS, id), name).toBeUndefined();
    }
  });

  it.each(SAVES)('leave an old save as it was: %s', (_name, progress) => {
    const stored: unknown = JSON.parse(JSON.stringify(progress));
    const loaded = loadProgress(stored);
    expect(loaded.status).toBe('ok');
    expect(loaded.progress).toEqual(progress);
    expect(resolveLook(loaded.progress, CATALOGUE, WORLDS)).toEqual(resolveLook(progress, BEFORE, WORLDS));
    for (const { id } of BEFORE.skins) {
      expect(ownsSkin(progress, CATALOGUE, id), id).toBe(ownsSkin(progress, BEFORE, id));
    }
  });

  it('are not shown as worn even to a save that names them and owns every key', () => {
    const look = { head: 'miner-helmet', top: 'dungarees', hair: 'bun' };
    const p = { ...freshProgress(), packs: ['keys_all'], keyUnlocked: MINE_THINGS.map(skinKey), look };
    expect(resolveLook(p, CATALOGUE, WORLDS)).toEqual(resolveLook(freshProgress(), CATALOGUE, WORLDS));
  });
});
