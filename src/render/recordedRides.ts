import { WORLDS } from '../content/worlds';
import { levelContext, rideDraft, type DraftRun, type PieceKind } from '../core';

/** A real ride on a level of the first world, ragdoll included; the tracks are the ones the level reports found. */
export const recordedRun = (name: keyof typeof RECORDED): DraftRun => {
  const [levelIndex, pieces] = RECORDED[name];
  const world = WORLDS.find((w) => w.id === 'w1');
  const level = world?.levels[levelIndex];
  const run = world && level && rideDraft({ pieces: [...pieces] }, levelContext(world, level));
  if (!run) throw new Error('no such ride');
  return run;
};

export const RECORDED = {
  hopAndFeet: [3, ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight']],
  twoHopsAndFeet: [3, ['curve-up', 'curve-down', 'bump', 'bump', 'curve-up']],
  feetNoHop: [0, ['curve-down', 'straight', 'straight']],
  fellWithHopAndStars: [3, ['straight', 'straight', 'curve-down', 'curve-up', 'bump', 'bump']],
  fellOneStar: [3, ['straight', 'curve-down', 'curve-down', 'straight']],
  flewOff: [0, ['curve-down', 'curve-down', 'curve-down']],
  flewOffAfterHop: [3, ['straight', 'bump', 'bump']],
  flewOffMidSlide: [3, ['straight', 'straight', 'bump', 'bump']],
  stalled: [1, ['curve-up', 'curve-up', 'curve-up', 'straight']],
} as const satisfies Record<string, readonly [number, readonly PieceKind[]]>;
