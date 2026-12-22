import { parentPort } from 'node:worker_threads';
import { canAddPiece } from '../src/core/draft';
import { levelContext, evaluateStars, type LevelContext, type WorldDef } from '../src/core/levels';
import { simulateRide } from '../src/core/ride';
import { scoreRide } from '../src/core/score';
import { buildTrack, type PieceKind } from '../src/core/track';

export interface LengthStats {
  total: number;
  finished: number;
  goalsMet: number;
  three: number;
  scores: Record<number, number>;
}

export interface Ranked {
  readonly score: number;
  readonly shape: string;
}

export interface ShardResult {
  readonly byLength: Record<number, LengthStats>;
  readonly top: readonly Ranked[];
  readonly best: Ranked | undefined;
}

export interface ShardTask {
  readonly world: WorldDef;
  readonly levelIndex: number;
  readonly prefix: readonly PieceKind[];
  readonly descend: boolean;
}

export const TOP_TRACKS = 10;

export const byRank = (a: Ranked, b: Ranked): number => b.score - a.score || (a.shape < b.shape ? -1 : 1);

export const mergeResults = (a: ShardResult, b: ShardResult): ShardResult => {
  const byLength: Record<number, LengthStats> = {};
  for (const source of [a.byLength, b.byLength]) {
    for (const [key, stats] of Object.entries(source)) {
      const into = (byLength[Number(key)] ??= { total: 0, finished: 0, goalsMet: 0, three: 0, scores: {} });
      into.total += stats.total;
      into.finished += stats.finished;
      into.goalsMet += stats.goalsMet;
      into.three += stats.three;
      for (const [score, count] of Object.entries(stats.scores)) {
        into.scores[Number(score)] = (into.scores[Number(score)] ?? 0) + count;
      }
    }
  }
  const candidates = [a.best, b.best].filter((r): r is Ranked => r !== undefined).sort(byRank);
  return {
    byLength,
    top: [...a.top, ...b.top].sort(byRank).slice(0, TOP_TRACKS),
    best: candidates[0],
  };
};

export const emptyResult: ShardResult = { byLength: {}, top: [], best: undefined };

export const runShard = ({ world, levelIndex, prefix, descend }: ShardTask): ShardResult => {
  const level = world.levels[levelIndex];
  if (!level) throw new Error(`no level ${String(levelIndex)}`);
  const context: LevelContext = levelContext(world, level);
  const byLength: Record<number, LengthStats> = {};
  let top: Ranked[] = [];
  let best: Ranked | undefined;

  const visit = (pieces: PieceKind[]): void => {
    const ride = simulateRide(buildTrack({ ...context.start, pieces }), context.params);
    const score = scoreRide(ride, pieces);
    const { goals, stars } = evaluateStars(level, ride, score);
    const met = goals[0] === true && goals[1] === true;
    const stats = (byLength[pieces.length] ??= { total: 0, finished: 0, goalsMet: 0, three: 0, scores: {} });
    stats.total += 1;
    if (stars === 3) stats.three += 1;
    if (goals[0]) stats.finished += 1;
    if (met) {
      stats.goalsMet += 1;
      stats.scores[score] = (stats.scores[score] ?? 0) + 1;
    }
    const entry = { score, shape: pieces.join(',') };
    if (top.length < TOP_TRACKS || byRank(entry, top[top.length - 1] ?? entry) < 0) {
      top = [...top, entry].sort(byRank).slice(0, TOP_TRACKS);
    }
    if (met && (best === undefined || byRank(entry, best) < 0)) best = entry;
  };

  const walk = (pieces: PieceKind[]): void => {
    visit(pieces);
    if (!descend || pieces.length >= context.budget) return;
    for (const kind of context.pieces) {
      if (canAddPiece({ pieces }, kind, context)) walk([...pieces, kind]);
    }
  };

  walk([...prefix]);
  return { byLength, top, best };
};

parentPort?.on('message', (task: ShardTask) => {
  parentPort?.postMessage(runShard(task));
});
