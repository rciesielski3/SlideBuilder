import { describe, expect, it } from 'vitest';
import { MAX_PIECES } from './draft';
import { simReport, type SimReportOptions } from './simReport';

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
    expect(report).toContain(`seed 1, tracks 40, pieces 1-${String(MAX_PIECES)}, start heading -40`);
    expect(report).toContain('startSpeed=0.5');
  });

  it('draws tracks of every length up to the draft limit', () => {
    const lengths = sectionLines(simReport({ seed: 1, count: 500 }), 'Fly-off rate by track length (pieces)').map(
      (line) => Number(line.trim().split(' ')[0]),
    );
    expect(lengths).toEqual(Array.from({ length: MAX_PIECES }, (_, i) => i + 1));
  });

  it('lists the ten best distinct tracks, best first and ties by piece names', () => {
    const rows = sectionLines(simReport({ seed: 1, count: 500 }), 'Top tracks').map((line) => {
      const [score = '', outcome = '', pieces = ''] = line.trim().split(/\s+/);
      return { score: Number(score), outcome, pieces };
    });
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((r) => r.pieces)).size).toBe(rows.length);
    expect(rows).toEqual([...rows].sort((a, b) => b.score - a.score || (a.pieces < b.pieces ? -1 : 1)));
    for (const row of rows) expect(row.pieces.split(',').length).toBeLessThanOrEqual(MAX_PIECES);
  });

  it('gives an all-straight track of maximum length as a reference', () => {
    expect(simReport(options)).toMatch(
      new RegExp(
        `Reference: ${String(MAX_PIECES)} straights\n  outcome \\w[\\w-]*  distance [\\d.]+  top speed [\\d.]+  score \\d+`,
      ),
    );
  });
});
