import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  DEFAULT_LOOK,
  levelContext,
  playbackAt,
  replayWindow,
  SLOWMO_SPEED,
  simulateRagdoll,
  simulateRide,
  type Ragdoll,
  type RideResult,
} from '../../core';
import { createRng } from '../../core/utils/rng';
import { WORLDS } from '../../content/worlds';
import { HAIRDOS } from '../lookArt/hair';
import { HATS } from '../lookArt/hats';
import { HEAD_OUTLINE, oval, outlined, roundEnds } from '../lookArt/paint';
import { paintedSpots, type Spot } from '../lookArt/recordingContext';
import { headOutline } from '../riderArt';
import {
  figureAt,
  HEAD_UNIT,
  ragdollParts,
  rideMotion,
  riderRadius,
  type Circle,
  type Parts,
  type RideFigure,
} from './riderPose';

const SCALE = 30;
const CRASHES_PER_WORLD = 20;
const RAD = Math.PI / 180;
const BEND_LIMIT = 35 * RAD;
const STEP_LIMIT = 16 * RAD;
const MIN_NECK = 0.29;
const MAX_NECK = 0.34;

interface Crashed {
  readonly id: string;
  readonly ride: RideResult;
  readonly crash: Ragdoll;
  readonly input: RideFigure;
}

const crashes = (): Crashed[] => {
  const rng = createRng(7);
  return WORLDS.flatMap((world) => {
    const found: Crashed[] = [];
    for (let i = 0; found.length < CRASHES_PER_WORLD; i++) {
      const level = world.levels[i % world.levels.length];
      if (!level) throw new Error('world without levels');
      const { budget, pieces, params, start } = levelContext(world, level);
      const track = Array.from(
        { length: 1 + Math.floor(rng() * budget) },
        () => pieces[Math.floor(rng() * pieces.length)] ?? 'straight',
      );
      const nodes = buildTrack({ ...start, pieces: track });
      const ride = simulateRide(nodes, params);
      const crash = simulateRagdoll(nodes, ride, undefined, params);
      if (!crash) continue;
      const input = { ride, crash, motion: rideMotion(ride), groundY: crash.groundY };
      found.push({ id: `${level.id} ${track.join(',')}`, ride, crash, input });
    }
    return found;
  });
};

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const bendOf = ({ head, torso }: Parts): number => wrap(head.angle - torso.angle);
const neckOf = ({ head, torso }: Parts): number =>
  Math.hypot(head.x - torso.x, head.y - torso.y) / (riderRadius(SCALE) / SCALE);

const crashParts = ({ input, ride, crash }: Crashed, index: number): Parts => {
  const frame = crash.frames[index];
  if (!frame) throw new Error('no such frame');
  const figure = figureAt(input, { phase: 'crash', pose: frame.pose }, ride.time + frame.t, 0, SCALE);
  if (figure.kind !== 'ragdoll') throw new Error('not a ragdoll');
  return figure.parts;
};

const sample = crashes();

describe('the head in a crash', () => {
  const all = sample.map((found) => ({ ...found, shown: found.crash.frames.map((_, i) => crashParts(found, i)) }));

  it('is checked on falls at the finish and on riders turned head down', () => {
    expect(all.some(({ ride }) => ride.dismount?.result === 'fell')).toBe(true);
    expect(all.some(({ shown }) => shown.some(({ torso }) => Math.cos(torso.angle) < -0.9))).toBe(true);
  });

  it('never bends further from the torso than a neck does, up to the final pose', () => {
    for (const { id, ride, crash, input, shown } of all) {
      const playback = playbackAt(ride, crash, Number.POSITIVE_INFINITY);
      const last = figureAt(input, playback, Number.POSITIVE_INFINITY, 0, SCALE);
      if (last.kind !== 'ragdoll') throw new Error('not a ragdoll');
      for (const [i, parts] of [...shown, last.parts].entries()) {
        expect(Math.abs(bendOf(parts)), `${id} frame ${String(i)}`).toBeLessThanOrEqual(BEND_LIMIT);
      }
    }
  });

  it('turns the neck without jerks', () => {
    for (const { id, shown } of all) {
      shown.slice(1).forEach((parts, i) => {
        const before = shown[i] ?? parts;
        expect(Math.abs(bendOf(parts) - bendOf(before)), `${id} frame ${String(i + 1)}`).toBeLessThanOrEqual(
          STEP_LIMIT,
        );
      });
    }
  });

  it('keeps the head at the neck', () => {
    for (const { id, shown } of all) {
      for (const [i, parts] of shown.entries()) {
        expect(neckOf(parts), `${id} frame ${String(i)}`).toBeGreaterThanOrEqual(MIN_NECK);
        expect(neckOf(parts), `${id} frame ${String(i)}`).toBeLessThanOrEqual(MAX_NECK);
      }
    }
  });

  it('draws the slow motion with the same head as the live fall', () => {
    let smoothed = 0;
    for (const found of all) {
      const { id, ride, crash, input } = found;
      const shownFirst = crashParts(found, 0);
      const { from, to } = replayWindow(crash);
      for (let since = crash.crashEnd; since < crash.crashEnd + (to - from) / SLOWMO_SPEED; since += 1 / 30) {
        const playback = playbackAt(ride, crash, ride.time + since);
        if (playback.phase !== 'slowmo') continue;
        const frame = crash.frames.find(({ pose }) => pose === playback.pose);
        if (!frame) throw new Error('slow motion plays a pose that is no frame');
        const replayed = figureAt(input, playback, ride.time + since, 0, SCALE);
        expect(replayed, id).toEqual(
          figureAt(input, { phase: 'crash', pose: frame.pose }, ride.time + frame.t, 0, SCALE),
        );
        const unsmoothed = ragdollParts(crash, { ...frame.pose }, frame.t, shownFirst, SCALE);
        if (replayed.kind !== 'ragdoll') throw new Error('not a ragdoll');
        if (Math.abs(bendOf(replayed.parts) - bendOf(unsmoothed)) > RAD) smoothed++;
      }
    }
    expect(smoothed).toBeGreaterThan(0);
  });

  it('leaves the simulated frames as they were', () => {
    for (const found of all) {
      const before = structuredClone(found.crash);
      found.crash.frames.forEach((_, i) => crashParts(found, i));
      expect(found.crash, found.id).toEqual(before);
    }
  });

  it('starts from the pose last shown, held or not', () => {
    for (const { id, ride, crash, input } of all) {
      for (const held of [0, 0.3]) {
        const waiting = figureAt(
          { ...input, crash: undefined },
          playbackAt(ride, undefined, ride.time),
          ride.time,
          held,
          SCALE,
        );
        const first = figureAt(input, playbackAt(ride, crash, ride.time), ride.time, held, SCALE);
        if (waiting.kind !== 'seated' || first.kind !== 'ragdoll') throw new Error('wrong figures');
        for (const name of ['head', 'torso'] as const) {
          const [a, b] = [first.parts[name], waiting.parts[name]];
          expect([a.x - b.x, a.y - b.y, wrap(a.angle - b.angle)].map(Math.abs), id).toEqual([
            expect.closeTo(0, 9),
            expect.closeTo(0, 9),
            expect.closeTo(0, 9),
          ]);
        }
      }
    }
  });
});

const framesWithNeck = (bends: readonly number[]): Ragdoll['frames'] =>
  bends.map((bend, i) => {
    const torso = { x: 0, y: 1, angle: 0 };
    return { t: i / 120, pose: { torso, head: { x: 0, y: 1.3, angle: bend }, arm: torso, leg: torso } };
  });

// long after the blend from the ride has died out
const drawnBends = (frames: Ragdoll['frames']): number[] => {
  const still = sample[0];
  if (!still) throw new Error('no crashes');
  const from = crashParts(still, 0);
  return frames.map(({ pose }) => bendOf(ragdollParts({ frames, groundY: 0 }, pose, 100, from, SCALE)));
};

describe('the neck smoothing', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('keeps both ends of a crash of %i frames exact and within the limit', (length) => {
    const bends = Array.from({ length }, (_, i) => (i % 2 === 0 ? 0.5 : -0.5));
    const drawn = drawnBends(framesWithNeck(bends));
    const limit = Math.abs(drawn[0] ?? 0);
    expect(limit).toBeLessThanOrEqual(BEND_LIMIT);
    expect(drawn.at(-1)).toBeCloseTo(Math.sign(bends.at(-1) ?? 0) * limit, 9);
    for (const bend of drawn) expect(Math.abs(bend)).toBeLessThanOrEqual(limit + 1e-9);
  });

  it('spreads a sudden bend evenly around the impact, so the head does not lag', () => {
    const drawn = drawnBends(framesWithNeck(Array.from({ length: 20 }, (_, i) => (i < 10 ? 0 : 0.4))));
    drawn.forEach((bend, i) => {
      expect(bend + (drawn[19 - i] ?? 0), `frame ${String(i)}`).toBeCloseTo(0.4, 9);
    });
    expect(drawn[6]).toBeCloseTo(0, 9);
    expect(drawn[13]).toBeCloseTo(0.4, 9);
  });
});

// what the head paints of itself and the hat
const paintedHead = (head: string): readonly Spot[] => {
  const hat = HATS[head];
  if (!hat) throw new Error('unknown hat');
  return paintedSpots((ctx) => {
    roundEnds(ctx);
    oval(ctx, 0, 0, 100, 100, outlined(0, HEAD_OUTLINE));
    hat.paint(ctx);
  });
};

// how far below its middle a head turned by `angle` reaches, from shapes with y down
const depth = (spots: readonly (readonly [number, number, number])[], angle: number): number =>
  Math.max(...spots.map(([x, y, r]) => y * Math.cos(angle) - x * Math.sin(angle) + r));

describe('the head on the ground', () => {
  it.each(Object.keys(HATS))('is outlined as far as the face and %s are painted', (head) => {
    const painted = paintedHead(head).map(({ x, y, r }) => [x, y, r] as const);
    const outline: readonly Circle[] = headOutline({ ...DEFAULT_LOOK, head });
    for (let degrees = 0; degrees < 360; degrees += 3) {
      const off = depth(outline, degrees * RAD) - depth(painted, degrees * RAD);
      expect(Math.abs(off), `at ${String(degrees)}`).toBeLessThanOrEqual(22);
    }
  });

  // the lamp stands out to the front, where the face alone would let it sink
  it('is outlined closely around the lamp of the miner helmet', () => {
    const painted = paintedHead('miner-helmet').map(({ x, y, r }) => [x, y, r] as const);
    const outline = headOutline({ ...DEFAULT_LOOK, head: 'miner-helmet' });
    for (let degrees = 220; degrees <= 320; degrees += 1) {
      const off = depth(outline, degrees * RAD) - depth(painted, degrees * RAD);
      expect(off, `at ${String(degrees)}`).toBeGreaterThanOrEqual(-1);
      expect(off, `at ${String(degrees)}`).toBeLessThanOrEqual(6);
    }
  });

  it.each(['top-hat', 'helmet', 'propeller-cap', 'crown', 'miner-helmet'])(
    'keeps the face and %s out of the ground all through the fall, without a jump into the crash',
    (head) => {
      const outline = headOutline({ ...DEFAULT_LOOK, head });
      const f = riderRadius(SCALE) / SCALE;
      for (const { id, ride, crash, input } of sample) {
        const dressedInput = { ...input, headOutline: outline };
        const at = (of: RideFigure, t: number): Parts => {
          const figure = figureAt(of, playbackAt(ride, crash, t), t, 0, SCALE);
          if (figure.kind !== 'ragdoll') throw new Error('not a ragdoll');
          return figure.parts;
        };
        expect(at(dressedInput, ride.time), id).toEqual(at(input, ride.time));
        for (const t of [...crash.frames.map((frame) => ride.time + frame.t), Number.POSITIVE_INFINITY]) {
          const { head } = at(dressedInput, t);
          const lowest = head.y - depth(outline, head.angle) * HEAD_UNIT * f;
          // one dp, for what the blend still holds back
          expect(lowest, `${id} at ${String(t)}`).toBeGreaterThanOrEqual(crash.groundY - 1 / SCALE);
        }
      }
    },
  );
});

const sandFall = (): Crashed => {
  const world = WORLDS.find(({ id }) => id === 'w1');
  const level = world?.levels.find(({ id }) => id === 'w1-l04');
  if (!world || !level) throw new Error('no level');
  const { params, start } = levelContext(world, level);
  const nodes = buildTrack({ ...start, pieces: ['straight', 'straight', 'curve-up', 'bump'] });
  const ride = simulateRide(nodes, params);
  const crash = simulateRagdoll(nodes, ride, undefined, params);
  if (!crash) throw new Error('no crash');
  return { id: 'w1-l04', ride, crash, input: { ride, crash, motion: rideMotion(ride), groundY: crash.groundY } };
};

describe('hair and the ground', () => {
  const falls = [sandFall(), ...sample.filter((_, i) => i % CRASHES_PER_WORLD === 0)];

  it.each(Object.keys(HATS))('never changes how high the body lies, with %s on the head', (head) => {
    for (const { id, ride, crash, input } of falls) {
      const heights = (hair: string): number[] => {
        const dressedInput = { ...input, headOutline: headOutline({ ...DEFAULT_LOOK, head, hair }) };
        const playback = playbackAt(ride, crash, Number.POSITIVE_INFINITY);
        const last = figureAt(dressedInput, playback, Number.POSITIVE_INFINITY, 0, SCALE);
        if (last.kind !== 'ragdoll') throw new Error('not a ragdoll');
        const found = { id, ride, crash, input: dressedInput };
        return [...crash.frames.map((_, i) => crashParts(found, i).torso.y), last.parts.torso.y];
      };
      const bald = heights('bald');
      for (const hair of Object.keys(HAIRDOS)) expect(heights(hair), `${id} ${hair}`).toEqual(bald);
    }
  });
});

describe('a hat that hits the ground early in the blend', () => {
  it.each([SCALE, 80])('stays on the ground at scale %i when the pose last shown was clear of it', (scale) => {
    const world = WORLDS.find(({ id }) => id === 'w2');
    const level = world?.levels.find(({ id }) => id === 'w2-l07');
    if (!world || !level) throw new Error('no level');
    const { params, start } = levelContext(world, level);
    const nodes = buildTrack({
      ...start,
      pieces: [
        'curve-up',
        'curve-down',
        'curve-down',
        'curve-down',
        'curve-down',
        'curve-down',
        'curve-up',
        'straight',
        'straight',
      ],
    });
    const ride = simulateRide(nodes, params);
    const crash = simulateRagdoll(nodes, ride, undefined, params);
    if (!crash) throw new Error('no crash');
    const outline = headOutline({ ...DEFAULT_LOOK, head: 'top-hat' });
    const input = { ride, crash, motion: rideMotion(ride), groundY: crash.groundY, headOutline: outline };
    const f = riderRadius(scale) / scale;
    for (const frame of crash.frames) {
      const figure = figureAt(input, { phase: 'crash', pose: frame.pose }, ride.time + frame.t, 0, scale);
      if (figure.kind !== 'ragdoll') throw new Error('not a ragdoll');
      const { head } = figure.parts;
      const lowest = head.y - depth(outline, head.angle) * HEAD_UNIT * f;
      expect(lowest, `at ${String(frame.t)}`).toBeGreaterThanOrEqual(crash.groundY - 1e-9);
    }
  });
});
