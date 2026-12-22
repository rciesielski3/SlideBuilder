import { DEMO_TRACK } from './demo';
import { MAX_PIECES } from './draft';
import { DEFAULT_RIDE, simulateRide, type Dismount, type Outcome, type RideParams } from './ride';
import { scoreRide } from './score';
import { buildTrack, PIECES, type PieceKind } from './track';
import { createRng, type Rng } from './utils/rng';

export interface SimReportOptions {
  readonly seed: number;
  readonly count: number;
}

const MIN_PIECES = 1;
const TOP_TRACKS = 10;
const KINDS = Object.keys(PIECES) as PieceKind[];

interface Run {
  readonly pieces: readonly PieceKind[];
  readonly outcome: Outcome;
  readonly distance: number;
  readonly topSpeed: number;
  readonly hops: number;
  readonly score: number;
  readonly exitSpeed: number;
  readonly dismount: Dismount | undefined;
}

const randomInt = (rng: Rng, size: number): number => Math.floor(rng() * size);

const runTrack = (pieces: readonly PieceKind[], params: RideParams): Run => {
  const ride = simulateRide(buildTrack({ ...DEMO_TRACK, pieces }), params);
  const { outcome, distance, topSpeed } = ride;
  return {
    pieces,
    outcome,
    distance,
    topSpeed,
    hops: ride.hops.length,
    score: scoreRide(ride, pieces),
    exitSpeed: Math.hypot(ride.exitVelocity.x, ride.exitVelocity.y),
    dismount: ride.dismount,
  };
};

export const randomPieces = (rng: Rng): PieceKind[] => {
  const length = MIN_PIECES + randomInt(rng, MAX_PIECES - MIN_PIECES + 1);
  const picks = Array.from({ length }, () => randomInt(rng, KINDS.length));
  return picks.flatMap((i) => KINDS.slice(i, i + 1));
};

const share = (part: number, whole: number): string =>
  `${String(part).padStart(5)} / ${String(whole).padEnd(5)} ${((100 * part) / whole).toFixed(1).padStart(5)}%`;

const spread = (values: readonly number[], format: (value: number) => string): string => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): string => format(sorted[Math.round(q * (sorted.length - 1))] ?? Number.NaN);
  return `min ${at(0)}  p25 ${at(0.25)}  median ${at(0.5)}  p75 ${at(0.75)}  max ${at(1)}`;
};

const scoreLine = (label: string, runs: readonly Run[]): string => {
  const scores = runs.map((r) => r.score);
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return `  ${label.padEnd(9)} ${spread(scores, String)}  mean ${mean.toFixed(1)}`;
};

const dismountLines = (runs: readonly Run[]): string[] => {
  const finished = runs.filter((r) => r.outcome === 'finished');
  if (finished.length === 0) return ['  n/a (no finished rides)'];
  const landed = finished.filter((r) => r.dismount?.result === 'landed').length;
  const metres = (value: number): string => value.toFixed(2);
  const impacts = finished.flatMap((r) => (r.dismount ? [r.dismount.impactSpeed] : []));
  return [
    `  landed       ${share(landed, finished.length)}`,
    `  fell         ${share(finished.length - landed, finished.length)}`,
    `  end speed    ${spread(
      finished.map((r) => r.exitSpeed),
      metres,
    )}`,
    `  impact speed ${spread(impacts, metres)}`,
  ];
};

const topTracks = (runs: readonly Run[]): string[] => {
  const byShape = new Map(runs.map((r) => [r.pieces.join(','), r]));
  return [...byShape]
    .sort(([a, runA], [b, runB]) => runB.score - runA.score || (a < b ? -1 : 1))
    .slice(0, TOP_TRACKS)
    .map(([shape, run]) => `  ${String(run.score).padStart(5)}  ${run.outcome.padEnd(9)} ${shape}`);
};

export const simReport = ({ seed, count }: SimReportOptions, params: RideParams = DEFAULT_RIDE): string => {
  const rng = createRng(seed);
  const runs = Array.from({ length: count }, () => runTrack(randomPieces(rng), params));
  const outcomes = [...new Set(runs.map((r) => r.outcome))].sort();
  const lengths = [...new Set(runs.map((r) => r.pieces.length))].sort((a, b) => a - b);
  const straight = runTrack(Array<PieceKind>(MAX_PIECES).fill('straight'), params);
  const withOutcome = (outcome: Outcome): Run[] => runs.filter((r) => r.outcome === outcome);
  const header = Object.entries({ ...params })
    .map(([key, value]) => `${key}=${String(Number(value.toFixed(5)))}`)
    .join(' ');

  return [
    `seed ${String(seed)}, tracks ${String(count)}, pieces ${String(MIN_PIECES)}-${String(MAX_PIECES)}, start heading ${String(DEMO_TRACK.startHeadingDeg)}`,
    header,
    '',
    'Outcomes',
    ...outcomes.map((o) => `  ${o.padEnd(9)} ${share(withOutcome(o).length, count)}`),
    '',
    'Dismount (finished rides, speeds in m/s)',
    ...dismountLines(runs),
    '',
    'Hop and fly-off rate by track length (pieces)',
    ...lengths.map((length) => {
      const same = runs.filter((r) => r.pieces.length === length);
      const hopped = same.filter((r) => r.hops > 0).length;
      const flewOff = same.filter((r) => r.outcome === 'flew-off').length;
      return `  ${String(length).padStart(2)}  hops ${share(hopped, same.length)}  flew-off ${share(flewOff, same.length)}`;
    }),
    '',
    'Score distribution',
    scoreLine('all', runs),
    ...outcomes.map((o) => scoreLine(o, withOutcome(o))),
    '',
    'Top tracks',
    ...topTracks(runs),
    '',
    `Reference: ${String(MAX_PIECES)} straights`,
    `  outcome ${straight.outcome}  distance ${straight.distance.toFixed(2)}  top speed ${straight.topSpeed.toFixed(2)}  score ${String(straight.score)}`,
    '',
  ].join('\n');
};
