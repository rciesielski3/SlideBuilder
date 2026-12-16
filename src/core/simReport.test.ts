import { describe, expect, it } from 'vitest';
import { simReport, type SimReportOptions } from './simReport';

const options: SimReportOptions = { seed: 1, count: 40 };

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
    expect(report).toContain('seed 1, tracks 40, pieces 1-10, start heading -40');
    expect(report).toContain('startSpeed=0.5');
  });
});
