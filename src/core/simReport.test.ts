import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import { MAX_PIECES } from './draft';
import { simulateRide } from './ride';
import { scoreRide } from './score';
import { randomPieces, simReport, type SimReportOptions } from './simReport';
import { buildTrack, type PieceKind } from './track';
import { createRng } from './utils/rng';

const options: SimReportOptions = { seed: 1, count: 40 };

const sectionLines = (report: string, title: string): string[] =>
  report.split(`${title}\n`)[1]?.split('\n\n')[0]?.trimEnd().split('\n') ?? [];

describe('simReport', () => {
  it('produces the same report for the same seed', () => {
    expect(simReport(options)).toBe(simReport(options));
  });

  it('produces a different report for another seed', () => {
    const body = (seed: number): string => simReport({ ...options, seed }).replace(/^seed .*$/m, '');
    expect(body(1)).not.toBe(body(2));
  });

  it('accounts for every track exactly once in the outcomes', () => {
    const section = simReport(options).split('Outcomes\n')[1]?.split('\n\n')[0] ?? '';
    const counts = [...section.matchAll(/(\d+) \/ 40/g)].map((match) => Number(match[1]));
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(options.count);
  });

  it('states the inputs it was generated from', () => {
    const report = simReport(options);
    expect(report).toContain(
      `seed 1, tracks 40, pieces 1-${String(MAX_PIECES)}, start heading ${String(DEMO_TRACK.startHeadingDeg)}`,
    );
    expect(report).toContain('startSpeed=0.5');
  });

  it('prints n/a for the dismount when no ride finished', () => {
    const report = simReport({ seed: 2, count: 1 });
    expect(sectionLines(report, 'Dismount (finished rides, speeds in m/s)')).toEqual(['  n/a (no finished rides)']);
    expect(report).not.toContain('NaN');
  });

  it('splits the finished rides into landed and fell with their speed spreads', () => {
    const report = simReport({ seed: 1, count: 500 });
    const finished = Number(/finished\s+(\d+) \//.exec(report)?.[1]);
    const [landed, fell] = sectionLines(report, 'Dismount (finished rides, speeds in m/s)').map((line) =>
      Number(/(\d+) \//.exec(line)?.[1]),
    );
    expect((landed ?? 0) + (fell ?? 0)).toBe(finished);
    expect(landed).toBeGreaterThan(fell ?? 0);
    expect(report).toMatch(/end speed\s+min [\d.]+ {2}p25 [\d.]+ {2}median [\d.]+ {2}p75 [\d.]+ {2}max [\d.]+/);
    expect(report).toMatch(/impact speed\s+min [\d.]+ {2}p25 [\d.]+ {2}median [\d.]+ {2}p75 [\d.]+ {2}max [\d.]+/);
  });

  it('draws tracks of every length up to the draft limit', () => {
    const lengths = sectionLines(
      simReport({ seed: 1, count: 500 }),
      'Hop and fly-off rate by track length (pieces)',
    ).map((line) => Number(line.trim().split(/\s+/)[0]));
    expect(lengths).toEqual(Array.from({ length: MAX_PIECES }, (_, i) => i + 1));
  });

  it('reports hop and fly-off rates by track length', () => {
    const seed = 1;
    const count = 500;
    const report = simReport({ seed, count });
    const rows = sectionLines(report, 'Hop and fly-off rate by track length (pieces)');
    const expected = new Map<number, { tracks: number; hops: number; flewOff: number }>();
    const rng = createRng(seed);
    for (let i = 0; i < count; i++) {
      const pieces = randomPieces(rng);
      const ride = simulateRide(buildTrack({ ...DEMO_TRACK, pieces }));
      const stats = expected.get(pieces.length) ?? { tracks: 0, hops: 0, flewOff: 0 };
      stats.tracks++;
      stats.hops += Number(ride.hops.length > 0);
      stats.flewOff += Number(ride.outcome === 'flew-off');
      expected.set(pieces.length, stats);
    }
    expect(
      rows.map((line) => {
        const match = /^\s*(\d+)\s+hops\s+(\d+)\s+\/\s+(\d+)\s+\S+\s+flew-off\s+(\d+)\s+\/\s+(\d+)/.exec(line);
        if (!match) throw new Error(`invalid hop rate row: ${line}`);
        return match.slice(1).map(Number);
      }),
    ).toEqual(
      [...expected]
        .sort(([lengthA], [lengthB]) => lengthA - lengthB)
        .map(([length, stats]) => [length, stats.hops, stats.tracks, stats.flewOff, stats.tracks]),
    );
  });

  it('lists the ten best distinct tracks, best first and ties by piece names', () => {
    const report = simReport({ seed: 1, count: 500 });
    const rows = sectionLines(report, 'Top tracks').map((line) => {
      const [score = '', outcome = '', pieces = ''] = line.trim().split(/\s+/);
      return { score: Number(score), outcome, pieces };
    });
    expect(rows).toHaveLength(10);
    expect(rows[0]?.score).toBe(Number(/^ {2}all .* max (\d+)/m.exec(report)?.[1]));
    expect(new Set(rows.map((r) => r.pieces)).size).toBe(rows.length);
    expect(rows).toEqual([...rows].sort((a, b) => b.score - a.score || (a.pieces < b.pieces ? -1 : 1)));
    for (const row of rows) expect(row.pieces.split(',').length).toBeLessThanOrEqual(MAX_PIECES);
  });

  it('is topped only by finished tracks that mix piece kinds', () => {
    const rows = sectionLines(simReport({ seed: 1, count: 500 }), 'Top tracks').map((line) => line.trim().split(/\s+/));
    expect(rows).toHaveLength(10);
    for (const [, outcome, pieces = ''] of rows) {
      expect(outcome).toBe('finished');
      expect(new Set(pieces.split(',')).size).toBeGreaterThan(1);
    }
  });

  it('gives an all-straight track of maximum length as a reference', () => {
    const pieces = Array<PieceKind>(MAX_PIECES).fill('straight');
    const ride = simulateRide(buildTrack({ ...DEMO_TRACK, pieces }));
    expect(sectionLines(simReport(options), `Reference: ${String(MAX_PIECES)} straights`)).toEqual([
      `  outcome ${ride.outcome}  distance ${ride.distance.toFixed(2)}  top speed ${ride.topSpeed.toFixed(2)}  score ${String(scoreRide(ride, pieces))}`,
    ]);
  });
});
