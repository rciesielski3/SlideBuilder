import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE, simulateRide, type RideResult } from './ride';
import { scoreRide } from './score';
import { buildTrack, type PieceKind, type TrackSpec } from './track';

const ride = (outcome: RideResult['outcome']): RideResult => ({
  outcome,
  distance: 10,
  topSpeed: 4,
  time: 3,
  samples: [],
  exitVelocity: { x: 0, y: 0 },
});

describe('scoreRide', () => {
  it('adds a proportional bonus for finishing', () => {
    expect(scoreRide(ride('finished'))).toBe(150);
  });

  it('halves the score after a fly-off', () => {
    expect(scoreRide(ride('flew-off'))).toBe(60);
  });

  it('keeps the base score when stalled', () => {
    expect(scoreRide(ride('stalled'))).toBe(120);
  });

  it('scores a timeout like a stall', () => {
    expect(scoreRide(ride('timeout'))).toBe(scoreRide(ride('stalled')));
  });
});

const DARING_TRACK: TrackSpec = {
  start: { x: 0, y: 10 },
  startHeadingDeg: -40,
  pieces: ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'curve-down'],
};

describe('scoring of simulated rides', () => {
  const run = (pieces: readonly PieceKind[], startSpeed = DEFAULT_RIDE.startSpeed): RideResult =>
    simulateRide(buildTrack({ ...DARING_TRACK, pieces }), { ...DEFAULT_RIDE, startSpeed });
  const singleStraight = run(['straight']);

  it('rewards a finished longer track over a finished single straight', () => {
    const longer = run(['straight', 'straight', 'straight']);
    expect([longer.outcome, singleStraight.outcome]).toEqual(['finished', 'finished']);
    expect(scoreRide(longer)).toBeGreaterThan(scoreRide(singleStraight));
  });

  it('rewards a fly-off on a daring track over a finished single straight', () => {
    const daring = run(DARING_TRACK.pieces);
    expect([daring.outcome, singleStraight.outcome]).toEqual(['flew-off', 'finished']);
    expect(scoreRide(daring)).toBeGreaterThan(scoreRide(singleStraight));
  });

  it('rewards finishing a track over flying off the same track', () => {
    const crest: PieceKind[] = ['curve-up', 'curve-down', 'straight'];
    const gentle = run(crest);
    const hasty = run(crest, 6);
    expect([gentle.outcome, hasty.outcome]).toEqual(['finished', 'flew-off']);
    expect(scoreRide(hasty)).toBeLessThan(scoreRide(gentle));
  });
});
