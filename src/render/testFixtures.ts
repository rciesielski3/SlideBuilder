import { levelContext, MAX_PIECES, PIECES, type LevelDef, type PieceKind, type WorldDef } from '../core';
import type { Gfx } from './draw';
import { startFlow, type FlowState, type LevelSession } from './utils/flow';

const ALL = Object.keys(PIECES) as PieceKind[];

const level = (id: string, budget: number, pieces?: readonly PieceKind[]): LevelDef => ({
  id,
  name: id,
  budget,
  ...(pieces && { pieces }),
  stars: [{ type: 'finish' }, { type: 'minHops', value: 1 }, { type: 'minScore', value: 300 }],
  reference: [],
});

export const TEST_WORLD: WorldDef = {
  schemaVersion: 1,
  id: 'tw',
  order: 1,
  name: 'tw',
  theme: 'playground',
  pieces: ALL,
  unlock: { minStars: 0 },
  levels: [level('t1', MAX_PIECES), level('t2', 4, ['straight', 'curve-down']), level('t3', MAX_PIECES)],
};

export const testSession = (levelIndex = 0): LevelSession => {
  const def = TEST_WORLD.levels[levelIndex];
  if (!def) throw new Error('no such test level');
  return { ref: { worldId: TEST_WORLD.id, levelIndex }, level: def, context: levelContext(TEST_WORLD, def) };
};

export const initialFlow: FlowState = startFlow(testSession());

// every call a drawing function makes on a Graphics object, as [method, ...arguments]
export const recordCalls = (draw: (gfx: Gfx) => void): unknown[][] => {
  const calls: unknown[][] = [];
  const gfx: object = new Proxy(
    {},
    {
      get:
        (_target, name) =>
        (...args: unknown[]): object => {
          calls.push([name, ...args]);
          return gfx;
        },
    },
  );
  draw(gfx as Gfx);
  return calls;
};
