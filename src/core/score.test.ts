import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import { MAX_PIECES, rideDraft } from './draft';
import { randomPieces } from './simReport';
import { createRng } from './utils/rng';
import { DEFAULT_RIDE, simulateRide, type RideResult } from './ride';
import { dismountBonus, hopBonus, scoreRide } from './score';
import { buildTrack, TRACK_START, type PieceKind } from './track';

const ride = (outcome: RideResult['outcome']): RideResult => ({
  outcome,
  distance: 10,
  topSpeed: 4,
  time: 3,
  samples: [],
  hops: [],
  exitVelocity: { x: 0, y: 0 },
  dismount: undefined,
});

const THREE_STRAIGHTS: PieceKind[] = ['straight', 'straight', 'straight'];

describe('hopBonus', () => {
  it('leaves the first hop of a ride unchanged', () => {
    expect(hopBonus(0.5, 0)).toBe(75);
  });

  it('pays each later hop less than the previous one for equal airtime', () => {
    const bonuses = Array.from({ length: 9 }, (_, i) => hopBonus(0.5, i));
    bonuses.slice(1).forEach((bonus, i) => {
      expect(bonus).toBeLessThan(bonuses[i] ?? 0);
    });
  });

  it('raises the score with every extra equal hop by a shrinking gain', () => {
    const hop = { takeoffT: 1, landingT: 2, airtime: 0.5 };
    const scores = Array.from({ length: 9 }, (_, k) =>
      scoreRide({ ...ride('finished'), hops: Array.from({ length: k }, () => hop) }, THREE_STRAIGHTS),
    );
    const gains = scores.slice(1).map((score, i) => score - (scores[i] ?? 0));
    expect(gains.every((gain) => gain > 0)).toBe(true);
    gains.slice(1).forEach((gain, i) => {
      expect(gain).toBeLessThan(gains[i] ?? 0);
    });
  });
});

describe('scoreRide', () => {
  it('adds diminishing variety and top speed style to a finish', () => {
    expect(scoreRide(ride('finished'), THREE_STRAIGHTS)).toBe(244);
  });

  it('restarts the variety gain when the piece kind changes', () => {
    expect(scoreRide(ride('finished'), ['straight', 'bump', 'straight'])).toBe(253);
  });

  it('scores a fly-off by distance alone', () => {
    expect(scoreRide(ride('flew-off'), THREE_STRAIGHTS)).toBe(50);
  });

  it('adds hop airtime only to a finished ride', () => {
    const hops = [
      { takeoffT: 1, landingT: 2, airtime: 1 },
      { takeoffT: 3, landingT: 3.5, airtime: 0.5 },
    ];
    const finished = { ...ride('finished'), hops };
    expect(scoreRide(finished, THREE_STRAIGHTS) - scoreRide(ride('finished'), THREE_STRAIGHTS)).toBe(203);
    for (const outcome of ['flew-off', 'stalled', 'timeout'] as const) {
      expect(scoreRide({ ...ride(outcome), hops }, THREE_STRAIGHTS)).toBe(scoreRide(ride(outcome), THREE_STRAIGHTS));
    }
  });

  it('gives no style to a stall', () => {
    expect(scoreRide(ride('stalled'), THREE_STRAIGHTS)).toBe(120);
  });

  it('scores a timeout like a stall', () => {
    expect(scoreRide(ride('timeout'), THREE_STRAIGHTS)).toBe(scoreRide(ride('stalled'), THREE_STRAIGHTS));
  });

  it('awards a 30-40 point bonus for a typical 0.23 s hop', () => {
    expect(hopBonus(0.227, 0)).toBeGreaterThanOrEqual(30);
    expect(hopBonus(0.227, 0)).toBeLessThanOrEqual(40);
  });

  it('finishes the demo with a clean hop and awards its bonus', () => {
    const pieces = DEMO_TRACK.pieces;
    const draft = rideDraft({ pieces });
    if (!draft) throw new Error('expected a ride draft');
    expect(draft.ride.outcome).toBe('finished');
    const hop = draft.ride.hops[0];
    if (!hop) throw new Error('expected the demo hop');

    const bonus = hopBonus(hop.airtime, 0);
    const withoutHop = scoreRide({ ...draft.ride, hops: [] }, pieces);
    expect(bonus).toBeGreaterThan(0);
    expect(draft.score - withoutHop).toBe(bonus);
  });
});

describe('scoring of simulated rides', () => {
  const run = (pieces: readonly PieceKind[], startSpeed = DEFAULT_RIDE.startSpeed): RideResult =>
    simulateRide(buildTrack({ ...TRACK_START, pieces }), { ...DEFAULT_RIDE, startSpeed });
  const score = (pieces: readonly PieceKind[], result = run(pieces)): number => scoreRide(result, pieces);
  const straights = (length: number): PieceKind[] => Array<PieceKind>(length).fill('straight');

  it('rewards a finished longer track over a finished single straight', () => {
    expect([run(straights(3)).outcome, run(straights(1)).outcome]).toEqual(['finished', 'finished']);
    expect(score(straights(3))).toBeGreaterThan(score(straights(1)));
  });

  it('rewards finishing a track over flying off the same track', () => {
    const crest: PieceKind[] = ['straight', 'curve-down', 'straight'];
    const gentle = run(crest);
    const hasty = run(crest, 20);
    expect([gentle.outcome, hasty.outcome]).toEqual(['finished', 'flew-off']);
    expect(score(crest, hasty)).toBeLessThan(score(crest, gentle));
  });

  it('rewards a short finish over a long-distance fly-off with the same piece count', () => {
    const long: PieceKind[] = ['bump', 'curve-down', 'bump', 'bump', 'bump', 'bump'];
    const short = straights(long.length);
    const flight = run(long);
    const finish = run(short);
    expect([flight.outcome, finish.outcome]).toEqual(['flew-off', 'finished']);
    expect(flight.distance).toBeGreaterThan(finish.distance);
    expect(score(short, finish)).toBeGreaterThan(score(long, flight));
  });

  it('rewards a mixed finish over an all-straight finish of maximum length', () => {
    const mixed: PieceKind[] = [
      'curve-up',
      'bump',
      'bump',
      'curve-up',
      'curve-down',
      'curve-down',
      ...straights(MAX_PIECES - 6),
    ];
    expect([mixed.length, run(mixed).outcome, run(straights(MAX_PIECES)).outcome]).toEqual([
      MAX_PIECES,
      'finished',
      'finished',
    ]);
    expect(score(mixed)).toBeGreaterThan(score(straights(MAX_PIECES)));
  });

  it('rewards variety alone when distance matches and top speed is no higher', () => {
    const mixed: PieceKind[] = ['curve-up', 'curve-down', 'straight', 'curve-up'];
    mixed.push(...straights(MAX_PIECES - mixed.length));
    const varied = run(mixed);
    const plain = run(straights(MAX_PIECES));
    expect([mixed.length, varied.outcome, plain.outcome]).toEqual([MAX_PIECES, 'finished', 'finished']);
    expect(varied.distance).toBeCloseTo(plain.distance);
    expect(varied.topSpeed).toBeLessThanOrEqual(plain.topSpeed);
    expect(score(mixed, varied)).toBeGreaterThan(score(straights(MAX_PIECES), plain));
  });

  it('gains strictly less from each further identical piece', () => {
    const tracks = Array.from({ length: MAX_PIECES }, (_, i) => straights(i + 1));
    expect(tracks.map((t) => run(t).outcome)).toEqual(tracks.map(() => 'finished'));
    const scores = tracks.map((t) => score(t) - dismountBonus(run(t)));
    const gains = scores.map((s, i) => s - (scores[i - 1] ?? 0));
    gains.slice(1).forEach((gain, i) => {
      expect(gain, `gains ${gains.join(' ')}`).toBeLessThan(gains[i] ?? 0);
    });
  });
});

describe('best simulated track (regression guard)', () => {
  it('is not made only of bumps', () => {
    const rng = createRng(1);
    let best: { score: number; pieces: PieceKind[] } = { score: -1, pieces: [] };
    for (let i = 0; i < 1500; i++) {
      const pieces = randomPieces(rng);
      const result = simulateRide(buildTrack({ ...TRACK_START, pieces }), DEFAULT_RIDE);
      const score = scoreRide(result, pieces);
      if (score > best.score) best = { score, pieces };
    }
    expect(best.pieces.some((piece) => piece !== 'bump')).toBe(true);
  });
});
