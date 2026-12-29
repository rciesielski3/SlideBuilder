import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../core/levels';
import type { PieceKind } from '../core/track';
import w1Fixture from './fixtures/w1-three-star-tracks.json';
import w2Fixture from './fixtures/w2-three-star-tracks.json';
import w3Fixture from './fixtures/w3-three-star-tracks.json';
import { starsOn } from './starsOn';
import { WORLDS } from './worlds';

const MAX_SHARED_SHARE = 0.1;

const piecesOf = (track: string): PieceKind[] => track.split(',') as PieceKind[];
const stored = { ...w1Fixture, ...w2Fixture, ...w3Fixture } as Readonly<Record<string, readonly string[]>>;

const pairs = WORLDS.flatMap((a) => WORLDS.filter((b) => b !== a).map((b) => ({ a, b })));

describe('levels of different worlds make different demands', () => {
  describe.each(pairs)('references of $a.id on $b.id', ({ a, b }) => {
    it.each(a.levels.flatMap((level, i) => (b.levels[i] ? [{ level, other: b.levels[i] }] : [])))(
      '$level.id reference does not give 3 stars on $other.id',
      ({ level, other }) => {
        expect(starsOn(b, other, level.reference)).toBeLessThan(3);
      },
    );
  });

  it('gives no two levels in any world the same reference track', () => {
    const seen = new Map<string, string>();
    for (const level of WORLDS.flatMap((world) => world.levels)) {
      const key = level.reference.join(',');
      expect(seen.get(key), `${level.id} repeats the reference of ${seen.get(key) ?? ''}`).toBeUndefined();
      seen.set(key, level.id);
    }
  });

  // regenerate with: pnpm exec jiti scripts/w1-three-star-tracks.ts, scripts/w2-three-star-tracks.ts and scripts/w3-three-star-tracks.ts (up to 100 distinct tracks per level; the smallest levels have fewer)
  const earlierPairs = pairs.filter(({ a, b }) => a.order < b.order && stored[a.levels[0]?.id ?? ''] !== undefined);
  const tracksOf = (level: LevelDef): PieceKind[][] => (stored[level.id] ?? []).map(piecesOf);

  describe.each(WORLDS.filter((world) => stored[world.levels[0]?.id ?? ''] !== undefined))(
    'stored 3-star tracks of $id',
    (world) => {
      it.each(world.levels)('still give 3 stars in their own world on $id', (level) => {
        const tracks = tracksOf(level);
        expect(tracks.length).toBeGreaterThan(0);
        expect(tracks.filter((pieces) => starsOn(world, level, pieces) !== 3)).toEqual([]);
      });
    },
  );

  describe.each(earlierPairs)('stored 3-star tracks of $a.id on $b.id', ({ a, b }) => {
    it.each(a.levels.flatMap((level, i) => (b.levels[i] ? [{ level, other: b.levels[i] }] : [])))(
      '$level.id give 3 stars on $other.id for at most 10%',
      ({ level, other }) => {
        const tracks = tracksOf(level);
        const shared = tracks.filter((pieces) => starsOn(b, other, pieces) === 3).length;
        expect(shared / tracks.length).toBeLessThanOrEqual(MAX_SHARED_SHARE);
      },
    );
  });
});
