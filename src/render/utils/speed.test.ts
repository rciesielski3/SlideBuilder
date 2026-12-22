import { describe, expect, it } from 'vitest';
import { toKmh } from './speed';

describe('toKmh', () => {
  it('converts metres per second to whole kilometres per hour', () => {
    expect([toKmh(0), toKmh(10), toKmh(10.2), toKmh(15.04)]).toEqual([0, 36, 37, 54]);
  });
});
