import { describe, expect, it } from 'vitest';
import { CATALOGUE } from './skins';
import { WORLDS } from './worlds';

const table = (worldId: string): string[] =>
  (WORLDS.find((w) => w.id === worldId)?.levels ?? []).flatMap((level, i) =>
    level.reward?.kind === 'skin' ? [`L${String(i + 1)} ${level.reward.id} ${level.reward.when}`] : [],
  );

describe('how the worlds hand out the things', () => {
  it('gives the playground a cap, a hoodie and the crown for three stars', () => {
    expect(table('w1')).toEqual(['L3 cap complete', 'L8 hoodie complete', 'L10 crown threeStars']);
  });

  it('gives the park a ponytail, an explorer hat and the explorer jacket for three stars', () => {
    expect(table('w2')).toEqual(['L4 ponytail complete', 'L8 explorer-hat complete', 'L10 explorer-jacket threeStars']);
  });

  it('gives winter a pom-pom hat, a side fringe, a bald head and the ski jacket for three stars', () => {
    expect(table('w3')).toEqual([
      'L3 pompom-hat complete',
      'L6 emo complete',
      'L8 bald complete',
      'L10 ski-jacket threeStars',
    ]);
  });

  it('gives the rainbow a propeller cap, a Hawaiian shirt and the top hat for three stars', () => {
    expect(table('w4')).toEqual(['L4 propeller-cap complete', 'L8 hawaiian-shirt complete', 'L10 top-hat threeStars']);
  });

  it('has no other reward than the thirteen of the table', () => {
    expect(WORLDS.map((w) => w.id)).toEqual(['w1', 'w2', 'w3', 'w4']);
    expect(WORLDS.flatMap((w) => w.levels.filter((l) => l.reward)).length).toBe(13);
    expect(
      WORLDS.flatMap((w) => w.levels.flatMap((l) => (l.reward && l.reward.kind !== 'skin' ? [l.id] : []))),
    ).toEqual([]);
  });

  it('has exactly four trophies, one per world, that need three stars', () => {
    const trophies = WORLDS.flatMap((w) => w.levels.flatMap((l) => (l.reward?.when === 'threeStars' ? [l.id] : [])));
    expect(trophies).toEqual(['w1-l10', 'w2-l10', 'w3-l10', 'w4-l10']);
  });

  it('lets the key pack open exactly the things that levels give for finishing, and the mine things that no level gives yet', () => {
    const finished = WORLDS.flatMap((w) =>
      w.levels.flatMap((l) => (l.reward?.when === 'complete' ? [l.reward.id] : [])),
    );
    const keyed = CATALOGUE.skins.filter((s) => s.key === true).map((s) => s.id);
    expect(finished).toHaveLength(9);
    expect([...keyed].sort()).toEqual([...finished, 'bun', 'dungarees'].sort());
  });
});

describe('when the worlds open', () => {
  it('opens the rainbow at 54 stars, winter at 36, the park at 16 and the playground at once', () => {
    expect(WORLDS.map((w) => [w.id, w.unlock.minStars])).toEqual([
      ['w1', 0],
      ['w2', 16],
      ['w3', 36],
      ['w4', 54],
    ]);
  });
});
