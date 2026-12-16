import { DEMO_TRACK } from './demo';
import { DEFAULT_RIDE, simulateRide, type Outcome, type RideParams } from './ride';
import { scoreRide } from './score';
import { buildTrack, PIECES, type PieceKind } from './track';
import { createRng, type Rng } from './utils/rng';

export interface SimReportOptions {
  readonly seed: number;
  readonly count: number;
}

const MIN_PIECES = 1;
const MAX_RANDOM_PIECES = 10;
const KINDS = Object.keys(PIECES) as PieceKind[];

interface Run {
  readonly length: number;
  readonly outcome: Outcome;
  readonly score: number;
}

const randomInt = (rng: Rng, size: number): number => Math.floor(rng() * size);

const randomRun = (rng: Rng, params: RideParams): Run => {
  const length = MIN_PIECES + randomInt(rng, MAX_RANDOM_PIECES - MIN_PIECES + 1);
  const picks = Array.from({ length }, () => randomInt(rng, KINDS.length));
  const pieces = picks.flatMap((i) => KINDS.slice(i, i + 1));
  const ride = simulateRide(buildTrack({ ...DEMO_TRACK, pieces }), params);
  return { length, outcome: ride.outcome, score: scoreRide(ride) };
};

const share = (part: number, whole: number): string =>
  `${String(part).padStart(5)} / ${String(whole).padEnd(5)} ${((100 * part) / whole).toFixed(1).padStart(5)}%`;

const scoreLine = (label: string, runs: readonly Run[]): string => {
  const scores = runs.map((r) => r.score).sort((a, b) => a - b);
  const at = (q: number): string => String(scores[Math.round(q * (scores.length - 1))]);
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return `  ${label.padEnd(9)} min ${at(0)}  p25 ${at(0.25)}  median ${at(0.5)}  p75 ${at(0.75)}  max ${at(1)}  mean ${mean.toFixed(1)}`;
};

export const simReport = ({ seed, count }: SimReportOptions, params: RideParams = DEFAULT_RIDE): string => {
  const rng = createRng(seed);
  const runs = Array.from({ length: count }, () => randomRun(rng, params));
  const outcomes = [...new Set(runs.map((r) => r.outcome))].sort();
  const lengths = [...new Set(runs.map((r) => r.length))].sort((a, b) => a - b);
  const withOutcome = (outcome: Outcome): Run[] => runs.filter((r) => r.outcome === outcome);
  const header = Object.entries({ ...params })
    .map(([key, value]) => `${key}=${String(Number(value.toFixed(5)))}`)
    .join(' ');

  return [
    `seed ${String(seed)}, tracks ${String(count)}, pieces ${String(MIN_PIECES)}-${String(MAX_RANDOM_PIECES)}, start heading ${String(DEMO_TRACK.startHeadingDeg)}`,
    header,
    '',
    'Outcomes',
    ...outcomes.map((o) => `  ${o.padEnd(9)} ${share(withOutcome(o).length, count)}`),
    '',
    'Fly-off rate by track length (pieces)',
    ...lengths.map((length) => {
      const same = runs.filter((r) => r.length === length);
      return `  ${String(length).padStart(2)}  ${share(same.filter((r) => r.outcome === 'flew-off').length, same.length)}`;
    }),
    '',
    'Score distribution',
    scoreLine('all', runs),
    ...outcomes.map((o) => scoreLine(o, withOutcome(o))),
    '',
  ].join('\n');
};
