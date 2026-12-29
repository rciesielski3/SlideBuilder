import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  DEFAULT_LOOK,
  levelContext,
  playbackAt,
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
import { figureAt, HEAD_UNIT, rideMotion, riderRadius, type Circle, type Parts, type RideFigure } from './riderPose';

const SCALE = 30;
const CRASHES_PER_WORLD = 20;
const RAD = Math.PI / 180;
const BEND_LIMIT = 35 * RAD;
const STEP_LIMIT = 16 * RAD;
const MIN_NECK = 0.29;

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

describe('the head in a crash', () => {
  const all = crashes().map((found) => ({ ...found, shown: found.crash.frames.map((_, i) => crashParts(found, i)) }));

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
      }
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

// what the head paints with a hat and a hairdo on, taken layer by layer, as a test cannot read what is clipped
const paintedHead = (head: string, hair: string): readonly Spot[] => {
  const hat = HATS[head];
  const hairdo = HAIRDOS[hair];
  if (!hat || !hairdo) throw new Error('unknown look');
  const behind = hat.open === true ? hairdo.back : (hairdo.tucked ?? hairdo.back);
  const crown = hat.open === true ? hairdo.top : hairdo.fringe;
  const hairSpots = paintedSpots((ctx) => {
    roundEnds(ctx);
    behind?.(ctx, 0);
    crown?.(ctx, 0);
  }).filter(({ y }) => y >= (hat.brim ?? Number.NEGATIVE_INFINITY));
  const rest = paintedSpots((ctx) => {
    roundEnds(ctx);
    oval(ctx, 0, 0, 100, 100, outlined(0, HEAD_OUTLINE));
    hat.paint(ctx);
  });
  return [...hairSpots, ...rest];
};

// how far below its middle a head turned by `angle` reaches, from shapes with y down
const depth = (spots: readonly (readonly [number, number, number])[], angle: number): number =>
  Math.max(...spots.map(([x, y, r]) => y * Math.cos(angle) - x * Math.sin(angle) + r));

describe('the head on the ground', () => {
  const looks = Object.keys(HATS).flatMap((head) => Object.keys(HAIRDOS).map((hair) => ({ head, hair })));

  it.each(looks)('is outlined as far as it is painted with $head and $hair', ({ head, hair }) => {
    const painted = paintedHead(head, hair).map(({ x, y, r }) => [x, y, r] as const);
    const outline: readonly Circle[] = headOutline({ ...DEFAULT_LOOK, head, hair });
    for (let degrees = 0; degrees < 360; degrees += 3) {
      const off = depth(outline, degrees * RAD) - depth(painted, degrees * RAD);
      expect(Math.abs(off), `at ${String(degrees)}`).toBeLessThanOrEqual(22);
    }
  });

  it('keeps a tall hat and long hair out of the ground all through the fall, without a jump into the crash', () => {
    const outline = headOutline({ ...DEFAULT_LOOK, head: 'top-hat', hair: 'long' });
    const f = riderRadius(SCALE) / SCALE;
    for (const { id, ride, crash, input } of crashes()) {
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
  });
});
