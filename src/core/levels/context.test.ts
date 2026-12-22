import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE } from '../ride';
import { TRACK_START } from '../track';
import { levelContext } from './context';
import type { LevelDef, WorldDef } from './schema';

const level: LevelDef = {
  id: 'w1-1',
  name: 'One',
  budget: 4,
  stars: [{ type: 'finish' }, { type: 'minScore', value: 100 }, { type: 'minScore', value: 200 }],
  reference: ['straight'],
};

const world: WorldDef = {
  schemaVersion: 1,
  id: 'w1',
  order: 1,
  name: 'World',
  theme: 'plain',
  pieces: ['straight', 'bump'],
  unlock: { minStars: 0 },
  levels: [level],
};

describe('levelContext', () => {
  it('gives the default ride, start and world pieces when nothing is overridden', () => {
    expect(levelContext(world, level)).toEqual({
      budget: 4,
      pieces: ['straight', 'bump'],
      params: DEFAULT_RIDE,
      start: TRACK_START,
    });
  });

  it('scales the default physics by the world modifier', () => {
    const { params } = levelContext(
      { ...world, physics: { gravityScale: 2, frictionScale: 3, dragScale: 0.5 } },
      level,
    );
    expect(params.gravity).toBe(DEFAULT_RIDE.gravity * 2);
    expect(params.friction).toBe(DEFAULT_RIDE.friction * 3);
    expect(params.drag).toBe(DEFAULT_RIDE.drag * 0.5);
  });

  it('overrides only the world fields the level gives, without multiplying', () => {
    const { params } = levelContext(
      { ...world, physics: { gravityScale: 2, frictionScale: 3, dragScale: 1.5 } },
      { ...level, physics: { frictionScale: 0.5, dragScale: 0.75 } },
    );
    expect(params.gravity).toBe(DEFAULT_RIDE.gravity * 2);
    expect(params.friction).toBe(DEFAULT_RIDE.friction * 0.5);
    expect(params.drag).toBe(DEFAULT_RIDE.drag * 0.75);
  });

  it('lets the level restrict the pieces', () => {
    expect(levelContext(world, { ...level, pieces: ['bump'] }).pieces).toEqual(['bump']);
  });

  it('applies the level start heading and speed', () => {
    const context = levelContext(world, { ...level, start: { startHeadingDeg: -10, startSpeed: 3 } });
    expect(context.start).toEqual({ ...TRACK_START, startHeadingDeg: -10 });
    expect(context.params.startSpeed).toBe(3);
  });

  it('keeps the default start for the field the level does not give', () => {
    const context = levelContext(world, { ...level, start: { startSpeed: 3 } });
    expect(context.start).toEqual(TRACK_START);
  });
});
