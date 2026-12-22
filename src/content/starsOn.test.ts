import { describe, expect, it } from 'vitest';
import { rideDraft } from '../core/draft';
import { evaluateStars, levelContext } from '../core/levels';
import { starsOn } from './starsOn';
import { WORLDS } from './worlds';

const levels = WORLDS.flatMap((world) => world.levels.map((level) => ({ world, level })));

describe('starsOn', () => {
  it.each(levels)('agrees with the full ride on the $level.id reference', ({ world, level }) => {
    const run = rideDraft({ pieces: level.reference }, levelContext(world, level));
    expect(run).toBeDefined();
    if (!run) return;
    expect(starsOn(world, level, level.reference)).toBe(evaluateStars(level, run.ride, run.score).stars);
  });

  it('gives no stars to an empty track or one over the budget', () => {
    const [{ world, level }] = levels as [(typeof levels)[number]];
    expect(starsOn(world, level, [])).toBe(0);
    expect(starsOn(world, level, Array<'straight'>(level.budget + 1).fill('straight'))).toBe(0);
  });

  it('gives no stars to a piece the level does not allow', () => {
    const found = levels.find(({ world, level }) => (level.pieces ?? world.pieces).length < 4);
    if (!found) throw new Error('expected a level with a restricted piece set');
    const allowed = found.level.pieces ?? found.world.pieces;
    const banned = (['straight', 'curve-down', 'curve-up', 'bump'] as const).find((p) => !allowed.includes(p));
    if (!banned) throw new Error('expected a banned piece');
    expect(starsOn(found.world, found.level, [banned])).toBe(0);
  });
});
