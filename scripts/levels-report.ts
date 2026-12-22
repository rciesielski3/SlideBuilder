import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { canAddPiece, rideDraft } from '../src/core/draft';
import {
  evaluateStars,
  levelContext,
  parseWorld,
  validateWorlds,
  type Goal,
  type LevelDef,
  type WorldDef,
} from '../src/core/levels';
import { PIECES, type PieceKind } from '../src/core/track';
import { emptyResult, mergeResults, type LengthStats, type ShardResult, type ShardTask } from './levels-shard';

const WORLDS_DIR = 'src/content/worlds';
const TARGET_SHARES = [0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.06, 0.04, 0.02, 0.01];
const MARGIN_MIN = 20;
const BUMP_CHECK_FROM_LEVEL = 4;
const SPLIT_DEPTH = 3;
const THRESHOLD_STEP = 10;
const ABBREV: Readonly<Record<PieceKind, string>> = { straight: 'S', 'curve-down': 'CD', 'curve-up': 'CU', bump: 'B' };

const loadWorlds = (): WorldDef[] => {
  const worlds = readdirSync(WORLDS_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => parseWorld(JSON.parse(readFileSync(join(WORLDS_DIR, file), 'utf8')) as unknown));
  validateWorlds(worlds);
  return worlds.sort((a, b) => a.order - b.order);
};

const legalPrefixes = (kinds: readonly PieceKind[], world: WorldDef, level: LevelDef, depth: number): PieceKind[][] => {
  const context = levelContext(world, level);
  let layer: PieceKind[][] = [[]];
  const all: PieceKind[][] = [];
  for (let d = 1; d <= depth; d++) {
    layer = layer.flatMap((prefix) =>
      kinds.filter((kind) => canAddPiece({ pieces: prefix }, kind, context)).map((kind) => [...prefix, kind]),
    );
    all.push(...layer);
  }
  return all;
};

const tasksFor = (world: WorldDef, levelIndex: number): ShardTask[] => {
  const level = world.levels[levelIndex];
  if (!level) return [];
  const depth = Math.min(SPLIT_DEPTH, level.budget);
  return legalPrefixes(level.pieces ?? world.pieces, world, level, depth).map((prefix) => ({
    world,
    levelIndex,
    prefix,
    descend: prefix.length === depth,
  }));
};

const runPool = async (tasks: readonly ShardTask[], workers: number): Promise<ShardResult[]> => {
  const results = tasks.map(() => emptyResult);
  const queue = tasks.map((task, index) => ({ task, index }));
  const pool: Worker[] = [];
  const run = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const w = new Worker(new URL('./levels-shard.ts', import.meta.url), { execArgv: ['--import', 'jiti/register'] });
      pool.push(w);
      let current = -1;
      const next = (): void => {
        const item = queue.shift();
        if (!item) {
          resolve();
          return;
        }
        current = item.index;
        w.postMessage(item.task);
      };
      w.on('message', (result: ShardResult) => {
        results[current] = result;
        next();
      });
      w.on('error', reject);
      w.on('exit', (code) => {
        if (code !== 0) reject(new Error(`levels worker exited with code ${String(code)}`));
      });
      next();
    });
  try {
    await Promise.all(Array.from({ length: Math.min(workers, tasks.length) }, run));
  } finally {
    await Promise.all(pool.map((w) => w.terminate()));
  }
  return results;
};

const countAtLeast = (stats: LengthStats, threshold: number): number =>
  Object.entries(stats.scores).reduce((sum, [score, count]) => sum + (Number(score) >= threshold ? count : 0), 0);

const suggestThreshold = (stats: LengthStats, target: number): number => {
  if (stats.total === 0) return THRESHOLD_STEP;
  const scores = Object.keys(stats.scores).map(Number);
  const top = Math.max(0, ...scores) + THRESHOLD_STEP;
  let threshold = THRESHOLD_STEP;
  while (threshold <= top && countAtLeast(stats, threshold) / stats.total > target) threshold += THRESHOLD_STEP;
  return threshold;
};

const pct = (part: number, whole: number): string => `${((100 * part) / whole).toFixed(1)}%`.replace('.', ',');
const fraction = (value: number): string => `${(100 * value).toFixed(1)}%`.replace('.', ',');

const goalText = (goal: Goal): string => ('value' in goal ? `${goal.type} ${String(goal.value)}` : goal.type);

const minScoreOf = (level: LevelDef): number => {
  const goal = level.stars[2];
  return goal.type === 'minScore' ? goal.value : 0;
};

const shapeOf = (shape: string): PieceKind[] => shape.split(',').filter((p): p is PieceKind => p in PIECES);

interface Row {
  readonly level: LevelDef;
  readonly index: number;
  readonly result: ShardResult;
  readonly full: LengthStats;
}

const summarize = (world: WorldDef, row: Row): { lines: string[]; table51: string; table52: string } => {
  const { level, index, result, full } = row;
  const target = TARGET_SHARES[index];
  const threshold = minScoreOf(level);
  const suggested = target === undefined ? undefined : suggestThreshold(full, target);
  const three = full.three;
  const randomShare = Object.values(result.byLength).reduce((sum, s) => sum + s.three / s.total, 0) / level.budget;
  const allTotal = Object.values(result.byLength).reduce((sum, s) => sum + s.total, 0);
  const allThree = Object.values(result.byLength).reduce((sum, s) => sum + s.three, 0);
  const refPieces = level.reference;
  const context = levelContext(world, level);
  const run = rideDraft({ pieces: refPieces }, context);
  const evalRef = run && evaluateStars(level, run.ride, run.score);
  const best = result.best;
  const bumps = result.top.map((r) => shapeOf(r.shape).filter((p) => p === 'bump').length);
  const allBumps = Array<PieceKind>(level.budget).fill('bump').join(',');
  const bumpAllowed = (level.pieces ?? world.pieces).includes('bump');
  const bumpCheck =
    index + 1 < BUMP_CHECK_FROM_LEVEL || !bumpAllowed
      ? 'n/a'
      : result.top.some((r) => r.shape === allBumps)
        ? 'FAIL'
        : 'PASS';
  const margin = run ? run.score - threshold : Number.NaN;
  const pieces = (level.pieces ?? world.pieces).map((p) => ABBREV[p]).join('+');
  const lines = [
    `${level.id} ${level.name}  budget ${String(level.budget)}  pieces ${pieces}  ★2 ${goalText(level.stars[1])}  ★3 minScore ${String(threshold)}`,
    `  target <=${String(100 * (target ?? 0))}%  suggested minScore ${String(suggested ?? '-')}  ${suggested === threshold ? 'OK' : 'DIFFERS'}`,
    `  full tracks ${String(full.total)}: >=1★ ${pct(full.finished, full.total)}  >=2★ ${pct(full.goalsMet, full.total)}  3★ ${pct(three, full.total)} (${String(three)})`,
    `  random 3★ ${fraction(randomShare)}  3★ tracks / all tracks ${String(allThree)} / ${String(allTotal)}`,
    `  reference ${refPieces.join(',')}  score ${String(run?.score)}  stars ${String(evalRef?.stars)}  margin ${String(margin)} ${margin >= MARGIN_MIN ? 'OK' : 'LOW'}`,
    `  best goal-satisfying track ${best ? `${String(best.score)} ${best.shape}` : 'none'}`,
    `  top ${String(result.top.length)} bumps ${bumps.join(' ')}  all-bumps-not-in-top ${bumpCheck}`,
    ...result.top.map((r) => `    ${String(r.score).padStart(5)} ${r.shape}`),
  ];
  const ride = run?.ride;
  const table51 = `| ${String(index + 1)} | ${pct(full.finished, full.total)} | ${pct(full.goalsMet, full.total)} | ${pct(three, full.total)} | ${fraction(randomShare)} | ${String(three)} / ${String(allTotal)} |`;
  const table52 = `| ${String(index + 1)} | \`${refPieces.join(',')}\` | ${String(ride?.hops.length)} | ${String(ride?.topSpeed.toFixed(1))} | ${String(ride?.time.toFixed(2))} | ${ride?.dismount?.result === 'landed' ? 'tak' : 'nie'} | ${String(run?.score)} | ${String(margin)} |`;
  return { lines, table51, table52 };
};

const table5 = (world: WorldDef): string[] =>
  world.levels.map((level, i) => {
    const pieces = (level.pieces ?? world.pieces).map((p) => ABBREV[p]).join('+');
    return `| ${String(i + 1)} | ${level.name} | ${String(level.budget)} | ${pieces} | ${goalText(level.stars[1])} | minScore ${String(minScoreOf(level))} |`;
  });

const main = async (): Promise<void> => {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const suggestOnly = args.includes('--suggest');
  const ids = args.filter((a) => !a.startsWith('--'));
  const worlds = loadWorlds();
  const workers = availableParallelism();
  for (const world of worlds) {
    const selected = world.levels.flatMap((level, index) =>
      ids.length === 0 || ids.includes(level.id) ? [index] : [],
    );
    const out51: string[] = [];
    const out52: string[] = [];
    for (const index of selected) {
      const level = world.levels[index];
      if (!level) continue;
      const started = Date.now();
      const tasks = tasksFor(world, index);
      const results = await runPool(tasks, workers);
      const result = results.reduce(mergeResults, emptyResult);
      const full = result.byLength[level.budget];
      if (!full) continue;
      const summary = summarize(world, { level, index, result, full });
      const target = TARGET_SHARES[index];
      if (suggestOnly) {
        process.stdout.write(
          `${level.id} target ${String(target)} suggested ${String(target === undefined ? '-' : suggestThreshold(full, target))} current ${String(minScoreOf(level))}\n`,
        );
      } else {
        process.stdout.write(
          `${summary.lines.join('\n')}\n  (${String(Math.round((Date.now() - started) / 1000))} s)\n\n`,
        );
      }
      out51.push(summary.table51);
      out52.push(summary.table52);
    }
    if (!suggestOnly && ids.length === 0) {
      process.stdout.write(
        [
          '| # | Nazwa | Budżet | Klocki | Cel ★2 | Cel ★3 |',
          '|---|---|---|---|---|---|',
          ...table5(world),
          '',
          '| # | ★1 | ★2 | ★3 | ★3 losowo | rozwiązań ★3 / torów |',
          '|---|---|---|---|---|---|',
          ...out51,
          '',
          '| # | reference | hopy | maks. m/s | czas s | na nogi | wynik | margines |',
          '|---|---|---|---|---|---|---|---|',
          ...out52,
          '',
        ].join('\n'),
      );
    }
  }
};

await main();
