import { describe, expect, it } from 'vitest';
import type { PieceKind } from '../core/track';
import fixture from './fixtures/w1-three-star-tracks.json';
import { starsOn } from './starsOn';
import { WORLDS } from './worlds';

const MAX_SHARED_SHARE = 0.1;

const [first, second] = WORLDS;
if (!first || !second) throw new Error('distinctness tests need two worlds');

const piecesOf = (track: string): PieceKind[] => track.split(',') as PieceKind[];
const stored = fixture as Readonly<Record<string, readonly string[]>>;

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

  // regenerate with: pnpm exec jiti scripts/w1-three-star-tracks.ts (up to 100 distinct tracks per level; the smallest levels have fewer)
  describe.each(first.levels.flatMap((level, i) => (second.levels[i] ? [{ level, other: second.levels[i] }] : [])))(
    'stored 3-star tracks of $level.id',
    ({ level, other }) => {
      const tracks = (stored[level.id] ?? []).map(piecesOf);

      it('still give 3 stars in world 1', () => {
        expect(tracks.length).toBeGreaterThan(0);
        expect(tracks.filter((pieces) => starsOn(first, level, pieces) !== 3)).toEqual([]);
      });

      it(`give 3 stars on ${other.id} for at most 10%`, () => {
        const shared = tracks.filter((pieces) => starsOn(second, other, pieces) === 3).length;
        expect(shared / tracks.length).toBeLessThanOrEqual(MAX_SHARED_SHARE);
      });
    },
  );
});
