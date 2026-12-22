import { describe, expect, it } from 'vitest';
import { canAddPiece, rideDraft } from '../core/draft';
import { evaluateStars, levelContext, parseWorld, validateWorlds } from '../core/levels';
import mockJson from './e2eWorlds/w2.json';
import { WORLDS } from './worlds';

const levels = WORLDS.flatMap((world) => world.levels.map((level) => ({ world, level })));

describe('world content', () => {
  it('loads at least one world, sorted by order, with unique ids', () => {
    expect(WORLDS.length).toBeGreaterThan(0);
    expect(WORLDS.map((w) => w.order)).toEqual([...WORLDS.map((w) => w.order)].sort((a, b) => a - b));
    expect(() => {
      validateWorlds(WORLDS);
    }).not.toThrow();
  });

  describe.each(levels)('$level.id reference', ({ world, level }) => {
    const context = levelContext(world, level);
    const goal = level.stars[2];
    const minScore = goal.type === 'minScore' ? goal.value : undefined;

    it('uses only allowed pieces and is a legal track', () => {
      level.reference.forEach((piece, i) => {
        expect(canAddPiece({ pieces: level.reference.slice(0, i) }, piece, context)).toBe(true);
      });
    });

    it('finishes with 3 stars above the threshold, deterministically', () => {
      const run = rideDraft({ pieces: level.reference }, context);
      expect(run?.ride.outcome).toBe('finished');
      expect(run && evaluateStars(level, run.ride, run.score).stars).toBe(3);
      if (minScore !== undefined) expect(run?.score).toBeGreaterThan(minScore);
      const again = rideDraft({ pieces: level.reference }, context);
      expect(again?.score).toBe(run?.score);
      expect(again?.ride).toEqual(run?.ride);
    });
  });
});

describe('e2e mock world', () => {
  const mock = parseWorld(mockJson);
  const all = [...WORLDS, mock];

  it('is a valid second world that opens at 16 stars of the first', () => {
    expect(() => {
      validateWorlds(all);
    }).not.toThrow();
    expect(mock).toMatchObject({ order: 2, unlock: { minStars: 16 } });
  });

  it.each(mock.levels)('$id reference finishes with 3 stars', (level) => {
    const run = rideDraft({ pieces: level.reference }, levelContext(mock, level));
    expect(run && evaluateStars(level, run.ride, run.score).stars).toBe(3);
  });
});
