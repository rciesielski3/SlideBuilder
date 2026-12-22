import { describe, expect, it } from 'vitest';
import { DEMO_TRACK } from './demo';
import {
  addPiece,
  canAddPiece,
  canRide,
  clear,
  DEFAULT_CONTEXT,
  draftSpec,
  emptyDraft,
  MAX_PIECES,
  rideDraft,
  undo,
  type TrackDraft,
} from './draft';
import type { LevelContext } from './levels/context';
import { RIDER_PARTS, simulateRagdoll } from './ragdoll';
import { playbackAt } from './replay';
import { DEFAULT_RIDE, needsRagdoll, simulateRide } from './ride';
import { scoreRide } from './score';
import { buildTrack, PIECES, type PieceKind } from './track';

const draftOf = (...pieces: PieceKind[]): TrackDraft =>
  pieces.reduce((draft, piece) => addPiece(draft, piece), emptyDraft);
const full = (): TrackDraft => draftOf(...Array.from({ length: MAX_PIECES }, (): PieceKind => 'straight'));

describe('track draft', () => {
  it('appends pieces in order without changing the earlier draft', () => {
    const one = addPiece(emptyDraft, 'bump');
    const two = addPiece(one, 'straight');
    expect(two.pieces).toEqual(['bump', 'straight']);
    expect(one.pieces).toEqual(['bump']);
    expect(emptyDraft.pieces).toEqual([]);
  });

  it('undoes only the last piece', () => {
    const draft = draftOf('bump', 'curve-up');
    expect(undo(draft).pieces).toEqual(['bump']);
    expect(draft.pieces).toEqual(['bump', 'curve-up']);
  });

  it('clears every piece', () => {
    expect(clear(draftOf('bump', 'curve-up'))).toEqual(emptyDraft);
  });

  it('ignores undo and clear on an empty draft', () => {
    expect(undo(emptyDraft)).toBe(emptyDraft);
    expect(clear(emptyDraft)).toBe(emptyDraft);
  });

  it('takes twelve pieces and ignores the thirteenth', () => {
    const draft = full();
    expect(MAX_PIECES).toBe(12);
    expect(draft.pieces).toHaveLength(MAX_PIECES);
    expect(addPiece(draft, 'bump')).toBe(draft);
  });

  it('can be ridden once it has a piece', () => {
    expect(canRide(emptyDraft)).toBe(false);
    expect(canRide(draftOf('straight'))).toBe(true);
  });

  it('starts from the same tower and heading as the demo track', () => {
    expect(draftSpec({ pieces: DEMO_TRACK.pieces })).toEqual(DEMO_TRACK);
  });
});

describe('rideDraft', () => {
  it('computes the track, ride, crash and score from the draft', () => {
    const draft = { pieces: DEMO_TRACK.pieces };
    const nodes = buildTrack(draftSpec(draft));
    const ride = simulateRide(nodes);
    expect(rideDraft(draft)).toEqual({
      params: DEFAULT_RIDE,
      nodes,
      ride,
      crash: simulateRagdoll(nodes, ride),
      score: scoreRide(ride, draft.pieces),
    });
  });

  it('gives a different ride for a different draft', () => {
    expect(rideDraft(draftOf('straight'))?.ride).not.toEqual(rideDraft(draftOf('straight', 'straight'))?.ride);
  });

  it('computes nothing for an empty draft', () => {
    expect(rideDraft(emptyDraft)).toBeUndefined();
  });
});

const KINDS = Object.keys(PIECES) as PieceKind[];
const extend = (drafts: readonly PieceKind[][]): PieceKind[][] =>
  drafts.flatMap((draft) => KINDS.map((kind) => [...draft, kind]));
const none: PieceKind[][] = [[]];
const singles = extend(none);
const pairs = extend(singles);
const maxed = KINDS.map((kind) => Array.from({ length: MAX_PIECES }, () => kind));

describe('every draft a player can build', () => {
  it.each([...singles, ...pairs, ...extend(pairs), ...maxed].map((pieces) => ({ name: pieces.join(' '), pieces })))(
    'gives a finite run that ends: $name',
    ({ pieces }) => {
      const run = rideDraft(draftOf(...pieces));
      if (!run) throw new Error('expected a run');
      const { nodes, ride, crash, score } = run;
      const numbers = [
        score,
        ride.time,
        ride.distance,
        ride.topSpeed,
        ride.exitVelocity.x,
        ride.exitVelocity.y,
        ...ride.hops.flatMap((hop) => [hop.takeoffT, hop.landingT, hop.airtime]),
        ...nodes.flatMap((n) => [n.x, n.y, n.heading]),
        ...ride.samples.flatMap((s) => [s.x, s.y, s.speed, s.heading]),
        ...(crash?.frames ?? []).flatMap((f) =>
          RIDER_PARTS.flatMap((part) => [f.pose[part].x, f.pose[part].y, f.pose[part].angle]),
        ),
      ];
      expect(numbers.filter((n) => !Number.isFinite(n))).toEqual([]);
      expect(ride.outcome).not.toBe('timeout');
      expect(ride.time).toBeGreaterThan(0);
      expect(ride.time).toBeLessThanOrEqual(DEFAULT_RIDE.maxTime);
      expect(crash === undefined).toBe(!needsRagdoll(ride));
      expect(playbackAt(ride, crash, Number.POSITIVE_INFINITY).phase).toBe('done');
    },
  );
});

describe('draft in a level', () => {
  const level: LevelContext = {
    ...DEFAULT_CONTEXT,
    budget: 2,
    pieces: ['straight', 'bump'],
    params: { ...DEFAULT_RIDE, gravity: DEFAULT_RIDE.gravity * 2, startSpeed: 3 },
    start: { ...DEFAULT_CONTEXT.start, startHeadingDeg: -10 },
  };

  it('refuses a piece outside the level', () => {
    expect(addPiece(emptyDraft, 'curve-down', level)).toBe(emptyDraft);
    expect(addPiece(emptyDraft, 'bump', level).pieces).toEqual(['bump']);
  });

  it('refuses a piece beyond the budget', () => {
    const two = addPiece(addPiece(emptyDraft, 'bump', level), 'straight', level);
    expect(two.pieces).toHaveLength(2);
    expect(addPiece(two, 'straight', level)).toBe(two);
  });

  it('keeps undo and clear independent of the level', () => {
    expect(undo(draftOf('bump', 'straight')).pieces).toEqual(['bump']);
    expect(clear(draftOf('bump'))).toEqual(emptyDraft);
  });

  it('builds the track from the level start', () => {
    expect(draftSpec(draftOf('bump'), level)).toEqual({ ...level.start, pieces: ['bump'] });
  });

  it('rides with the level params and records them on the run', () => {
    const draft = draftOf('curve-down', 'curve-down', 'curve-down', 'curve-down');
    const run = rideDraft(draft, level);
    const nodes = buildTrack(draftSpec(draft, level));
    expect(run?.params).toBe(level.params);
    expect(run?.ride).toEqual(simulateRide(nodes, level.params));
    expect(run?.ride).not.toEqual(rideDraft(draft)?.ride);
  });

  it('simulates the crash with the level gravity', () => {
    const draft = draftOf('curve-down', 'curve-down', 'curve-down', 'curve-down');
    const run = rideDraft(draft, level);
    expect(run?.crash).toBeDefined();
    expect(run?.crash).toEqual(
      simulateRagdoll(run?.nodes ?? [], run?.ride ?? simulateRide([]), undefined, level.params),
    );
    expect(run?.crash).not.toEqual(simulateRagdoll(run?.nodes ?? [], run?.ride ?? simulateRide([])));
  });
});

describe('turning back', () => {
  it('rejects the first piece that makes the track go backwards and keeps the earlier ones', () => {
    let draft = emptyDraft;
    let rejectedAt = -1;
    for (let i = 0; i < MAX_PIECES; i++) {
      const next = addPiece(draft, 'curve-up');
      if (next === draft) {
        rejectedAt = i;
        break;
      }
      draft = next;
    }
    expect(rejectedAt).toBeGreaterThan(0);
    expect(draft.pieces).toHaveLength(rejectedAt);
    expect(canAddPiece(draft, 'curve-up')).toBe(false);
    expect(canAddPiece(draft, 'curve-down')).toBe(true);
  });

  it('applies inside a level too', () => {
    const level: LevelContext = { ...DEFAULT_CONTEXT, budget: 12 };
    const turned = Array.from({ length: 12 }, (): PieceKind => 'curve-up').reduce(
      (draft, piece) => addPiece(draft, piece, level),
      emptyDraft,
    );
    expect(turned.pieces.length).toBeLessThan(12);
  });
});
