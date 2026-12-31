import { describe, expect, it, vi } from 'vitest';
import {
  buildTrack,
  DEFAULT_LOOK,
  levelContext,
  playbackAt,
  RIDER_JOINTS,
  RIDER_SEAT,
  simulateRagdoll,
  simulateRide,
  type PieceKind,
  type Ragdoll,
  type RideResult,
} from '../../core';
import { createRng } from '../../core/utils/rng';
import { WORLDS } from '../../content/worlds';
import { paintedSpots, type Spot } from '../lookArt/recordingContext';
import { RIDER_ART } from '../riderArt';
import {
  figureAt,
  PART_BOUNDS,
  ragdollParts,
  rideMotion,
  riderRadius,
  seatedParts,
  STANDING_UNIT,
  type Parts,
  type RideFigure,
} from './riderPose';
import { MIN_PLAYBACK_SCALE } from './view';
import { HATS } from '../lookArt/hats';
import { headOutline } from '../riderArt';

// the sweeps over every crash take much longer beside the other suites on a busy machine
vi.setConfig({ testTimeout: 60_000 });

const RAD = Math.PI / 180;
const SCALE = 30;
const SCALES = [10, SCALE, 80];
const CRASHES_PER_WORLD = 15;
const BACK_LIMIT = 40 * RAD;
// a flailing arm turns fast on an impact, over 50 degrees a frame on some tracks; a flip to the other side of the
// body is half a turn
const STEP_LIMIT = 75 * RAD;
const BLEND_RATE = 9;
const BACK_SLIDE: readonly PieceKind[] = [
  'bump',
  'bump',
  'bump',
  'straight',
  'straight',
  'bump',
  'straight',
  'curve-up',
  'bump',
];

interface Crashed {
  readonly id: string;
  readonly ride: RideResult;
  readonly crash: Ragdoll;
  readonly input: RideFigure;
}

const crashOf = (worldId: string, levelIndex: number, pieces: readonly PieceKind[]): Crashed | undefined => {
  const world = WORLDS.find(({ id }) => id === worldId);
  const level = world?.levels[levelIndex];
  if (!world || !level) throw new Error('no level');
  const { params, start } = levelContext(world, level);
  const nodes = buildTrack({ ...start, pieces: [...pieces] });
  const ride = simulateRide(nodes, params);
  const crash = simulateRagdoll(nodes, ride, undefined, params);
  if (!crash) return undefined;
  const input = { ride, crash, motion: rideMotion(ride), groundY: crash.groundY };
  return { id: `${level.id} ${pieces.join(',')}`, ride, crash, input };
};

const crashes = (): readonly Crashed[] => {
  const rng = createRng(11);
  return WORLDS.flatMap((world) => {
    const found: Crashed[] = [];
    for (let i = 0; found.length < CRASHES_PER_WORLD; i++) {
      const levelIndex = i % world.levels.length;
      const level = world.levels[levelIndex];
      if (!level) throw new Error('world without levels');
      const { budget, pieces } = levelContext(world, level);
      const track = Array.from(
        { length: 1 + Math.floor(rng() * budget) },
        () => pieces[Math.floor(rng() * pieces.length)] ?? 'straight',
      );
      const crashed = crashOf(world.id, levelIndex, track);
      if (crashed) found.push(crashed);
    }
    return found;
  });
};

const backSlide = crashOf('w2', 4, BACK_SLIDE);
if (!backSlide) throw new Error('the back slide no longer crashes');
const sample: readonly Crashed[] = [...crashes(), backSlide];

const partsAt = ({ input, ride, crash }: Crashed, index: number, scale: number): Parts => {
  const frame = crash.frames[index];
  if (!frame) throw new Error('no such frame');
  const figure = figureAt(input, { phase: 'crash', pose: frame.pose }, ride.time + frame.t, 0, scale);
  if (figure.kind !== 'ragdoll') throw new Error('not a ragdoll');
  return figure.parts;
};

const shown = sample.map((found) => ({ ...found, parts: found.crash.frames.map((_, i) => partsAt(found, i, SCALE)) }));

/** The pose the ride leaves on screen, which the crash starts from. */
const lastShown = ({ input, ride }: Crashed, scale: number): Parts => {
  const figure = figureAt({ ...input, crash: undefined }, playbackAt(ride, undefined, ride.time), ride.time, 0, scale);
  if (figure.kind !== 'seated') throw new Error('not seated');
  return figure.parts;
};

const ARMS = ['arm', 'arm2'] as const;
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
// from the torso: 0 along the body, a quarter turn to the front, half a turn over the head
const bendOf = (parts: Parts, name: (typeof ARMS)[number]): number =>
  wrap(parts[name].angle - parts.torso.angle - Math.PI / 2) + Math.PI / 2;
// how far a bend is behind the back, below the hip or over the head
const behind = (bend: number): number => Math.max(0, -bend, bend - Math.PI);

describe('the arms in a crash', () => {
  it('start exactly from the pose last shown', () => {
    for (const found of shown) {
      const from = lastShown(found, SCALE);
      for (const name of ARMS) {
        const first = found.parts[0]?.[name] ?? from.torso;
        expect(
          [first.x - from[name].x, first.y - from[name].y, wrap(first.angle - from[name].angle)],
          found.id,
        ).toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9), expect.closeTo(0, 9)]);
      }
    }
  });

  it('never go further behind the back than a shoulder does, once what the ride left has died out', () => {
    let worst = 0;
    for (const found of shown) {
      const from = lastShown(found, SCALE);
      found.parts.forEach((parts, i) => {
        const t = found.crash.frames[i]?.t ?? 0;
        for (const name of ARMS) {
          const left = Math.max(0, behind(wrap(from[name].angle - from.torso.angle)) - BACK_LIMIT);
          const over = behind(bendOf(parts, name)) - BACK_LIMIT - left * Math.exp(-t * BLEND_RATE);
          worst = Math.max(worst, over);
        }
      });
    }
    expect(worst / RAD).toBeLessThanOrEqual(1e-6);
  });

  it('turn without flipping from one side of the body to the other', () => {
    const flips: string[] = [];
    for (const { id, parts } of shown) {
      for (let i = 1; i < parts.length; i++) {
        const [now, before] = [parts[i], parts[i - 1]];
        if (!now || !before) continue;
        for (const name of ARMS) {
          const step = wrap(now[name].angle - before[name].angle);
          if (Math.abs(step) <= STEP_LIMIT) continue;
          const at = [before[name].angle, now[name].angle, now.torso.angle].map((a) => (wrap(a) / RAD).toFixed(0));
          flips.push(`${id} ${name} frame ${String(i)}: ${at.join(' ')}`);
        }
      }
    }
    expect(flips).toEqual([]);
  });

  it('hang from the shoulder at their full length', () => {
    const half = (0.17 * riderRadius(SCALE)) / SCALE;
    for (const { id, parts } of shown) {
      for (const frame of parts) {
        for (const name of ARMS) {
          const { x, y, angle } = frame[name];
          const shoulder = { x: x - Math.sin(angle) * half, y: y + Math.cos(angle) * half };
          const reach = Math.hypot(shoulder.x - frame.torso.x, shoulder.y - frame.torso.y) / (2 * half);
          expect(reach, id).toBeGreaterThan(0.3);
          expect(reach, id).toBeLessThan(0.7);
        }
      }
    }
  });

  it('stay on the shoulder joint of the torso, once what the ride left has died out', () => {
    const joint = RIDER_JOINTS.find(({ part }) => part === 'arm');
    if (!joint) throw new Error('no shoulder joint');
    const { x: seatX, y: seatY, angle: seatAngle } = RIDER_SEAT.torso;
    const inAxes = (x: number, y: number, angle: number): [number, number] => [
      x * Math.cos(angle) + y * Math.sin(angle),
      y * Math.cos(angle) - x * Math.sin(angle),
    ];
    const [jointX, jointY] = inAxes(joint.anchor.x - seatX, joint.anchor.y - seatY, seatAngle);
    const f = riderRadius(SCALE) / SCALE;
    let off = 0;
    for (const { parts, crash } of shown) {
      parts.forEach((frame, i) => {
        if ((crash.frames[i]?.t ?? 0) < 1.5) return;
        for (const name of ARMS) {
          const { x, y, angle } = frame[name];
          const [atX, atY] = inAxes(
            x - Math.sin(angle) * 0.17 * f - frame.torso.x,
            y + Math.cos(angle) * 0.17 * f - frame.torso.y,
            frame.torso.angle,
          );
          off = Math.max(off, Math.hypot(atX / f - jointX, atY / f - jointY));
        }
      });
    }
    expect(off).toBeLessThanOrEqual(1e-5);
  });

  it('do not shake back and forth', () => {
    let reversals = 0;
    for (const { parts } of shown) {
      for (const name of ARMS) {
        let last = 0;
        parts.forEach((now, i) => {
          const before = parts[i - 1];
          if (!before) return;
          const step = wrap(bendOf(now, name) - bendOf(before, name));
          if (step * last < 0 && Math.min(Math.abs(step), Math.abs(last)) > 5 * RAD) reversals++;
          last = step;
        });
      }
    }
    // a real knock turns an arm round now and then; a shake would do it thousands of times
    expect(reversals).toBeLessThanOrEqual(5);
  });

  it('are drawn the same however the playback jumps back', () => {
    for (const found of shown.filter((_, i) => i % 5 === 0)) {
      const copy = { ...found.crash, frames: [...found.crash.frames] };
      const again = { ...found, crash: copy, input: { ...found.input, crash: copy } };
      for (let i = copy.frames.length - 1; i >= 0; i -= 7) {
        expect(partsAt(again, i, SCALE), found.id).toEqual(found.parts[i]);
      }
    }
  });
});

const lowestSpot = (): ((parts: Parts, name: (typeof ARMS)[number], scale: number) => number) => {
  const spots = paintedSpots(RIDER_ART.arm.paint);
  const height = ({ x, y, r }: Spot, angle: number): number => x * Math.sin(angle) - y * Math.cos(angle) - r;
  return (parts, name, scale) =>
    parts[name].y +
    Math.min(...spots.map((spot) => height(spot, parts[name].angle))) * STANDING_UNIT * (riderRadius(scale) / scale);
};

/** How high the lowest corner of the torso and leg boxes, and the bare head, stand above the ground. */
const bodyClearance = (parts: Parts, groundY: number, scale: number): number => {
  const f = riderRadius(scale) / scale;
  const corners = (['torso', 'leg'] as const).flatMap((name) => {
    const { left, top, right, bottom } = PART_BOUNDS[name];
    const { y, angle } = parts[name];
    return [left, right].flatMap((ax) =>
      [top, bottom].map((ay) => y + (ax * Math.sin(angle) - ay * Math.cos(angle)) * STANDING_UNIT * f),
    );
  });
  return Math.min(...corners, parts.head.y - 0.185 * f) - groundY;
};

describe('the arms and the ground', () => {
  it('leave the body where the rest of it lies', () => {
    let hovering = 0;
    for (const found of sample) {
      const { crash, ride } = found;
      for (const scale of SCALES) {
        const from = lastShown(found, scale);
        const floating = seatedParts(
          ride.samples.at(-1) ?? { x: 0, y: 0, heading: 0 },
          found.input.motion(ride.time),
          scale,
        );
        for (const { pose } of crash.frames) {
          const settled = ragdollParts(crash, pose, Number.POSITIVE_INFINITY, floating, scale);
          if (settled.torso.y - pose.torso.y > 1e-9) {
            hovering = Math.max(hovering, bodyClearance(settled, crash.groundY, scale) * scale);
          }
        }
        expect(from.torso.y).toBeGreaterThan(crash.groundY);
      }
    }
    expect(hovering).toBeLessThanOrEqual(1e-6);
  });

  // an arm that has to cross from one side of straight down to the other while it is down cannot do it above ground
  it('go into the ground only for the moment it takes to cross to the other side', () => {
    const lowest = lowestSpot();
    for (const scale of [...SCALES, MIN_PLAYBACK_SCALE]) {
      let dips = 0;
      let longest = 0;
      let deepest = 0;
      for (const found of sample) {
        const under = { arm: 0, arm2: 0 };
        found.crash.frames.forEach((_, i) => {
          const parts = partsAt(found, i, scale);
          for (const name of ARMS) {
            const depth = (found.crash.groundY - lowest(parts, name, scale)) / (riderRadius(scale) / scale);
            if (depth <= 1e-6) {
              under[name] = 0;
              continue;
            }
            if (under[name]++ === 0) dips++;
            longest = Math.max(longest, under[name]);
            deepest = Math.max(deepest, depth);
          }
        });
      }
      expect(longest, `frames under at ${String(scale)}`).toBeLessThanOrEqual(4);
      // in rider radii
      expect(deepest, `depth at ${String(scale)}`).toBeLessThanOrEqual(0.09);
      // a rider drawn smaller than a ride is ever played at has longer arms for the ground, and dips more often
      expect(dips, `dips at ${String(scale)}`).toBeLessThanOrEqual(scale < 26 ? 28 : 19);
      // the smallest rider a ride is played at, where the arm is already clearer of the ground
      if (scale === MIN_PLAYBACK_SCALE) expect(deepest * riderRadius(scale)).toBeLessThanOrEqual(6.8);
    }
  });
});

describe('the arms of a rider in a hat', () => {
  // the hat keeps the head, and with it the shoulders, further from the ground than the bare head the other tests use
  it.each(Object.keys(HATS))('turn without jumping under the %s', (head) => {
    let largest = 0;
    for (const found of sample) {
      const dressed = { ...found, input: { ...found.input, headOutline: headOutline({ ...DEFAULT_LOOK, head }) } };
      let before: Parts | undefined;
      found.crash.frames.forEach((_, i) => {
        const parts = partsAt(dressed, i, MIN_PLAYBACK_SCALE);
        for (const name of ARMS) {
          if (before) largest = Math.max(largest, Math.abs(wrap(parts[name].angle - before[name].angle)));
        }
        before = parts;
      });
    }
    // what the arms do on these crashes; an arm switching sides unplanned turns 80 degrees and more
    expect(largest / RAD).toBeLessThanOrEqual(52);
  });

  it('are planned once for a crash however the camera zooms, and do not jump while it does', () => {
    const found = sample.at(-1);
    if (!found) throw new Error('no back slide');
    let walks = 0;
    const frames = [...found.crash.frames];
    frames.map = <T>(to: (frame: (typeof frames)[number], i: number, all: typeof frames) => T): T[] => {
      walks++;
      return Array.from(frames, (frame, i) => to(frame, i, frames));
    };
    const crash = { ...found.crash, frames };
    const worn = {
      ...found,
      crash,
      input: { ...found.input, crash, headOutline: headOutline({ ...DEFAULT_LOOK, head: 'helmet' }) },
    };
    partsAt(worn, 0, MIN_PLAYBACK_SCALE);
    const once = walks;
    let largest = 0;
    let before: Parts | undefined;
    frames.forEach((_, i) => {
      const parts = partsAt(worn, i, MIN_PLAYBACK_SCALE + ((i * 7) % 33));
      for (const name of ARMS) {
        if (before) largest = Math.max(largest, Math.abs(wrap(parts[name].angle - before[name].angle)));
      }
      before = parts;
    });
    expect(walks).toBe(once);
    expect(largest / RAD).toBeLessThanOrEqual(52);
  });

  it('are planned again for another pose left by the ride', () => {
    for (const found of sample) {
      const from = lastShown(found, MIN_PLAYBACK_SCALE);
      const turned = { ...from, arm: { ...from.arm, angle: from.arm.angle + Math.PI } };
      const all = (crash: Ragdoll, left: Parts): Parts[] =>
        crash.frames.map(({ pose, t }) => ragdollParts(crash, pose, t, left, MIN_PLAYBACK_SCALE));
      all(found.crash, from);
      const unplanned = { ...found.crash, frames: [...found.crash.frames] };
      expect(all(found.crash, turned), found.id).toEqual(all(unplanned, turned));
    }
  });

  // the plan of a crash is kept between frames, so it has to be made again for whatever changes the drawing
  it('are drawn as if never planned before, after another hat or another size of rider', () => {
    const wearing = (found: Crashed, head: string): Crashed => ({
      ...found,
      input: { ...found.input, headOutline: headOutline({ ...DEFAULT_LOOK, head }) },
    });
    const unplanned = (found: Crashed): Crashed => {
      const crash = { ...found.crash, frames: [...found.crash.frames] };
      return { ...found, crash, input: { ...found.input, crash } };
    };
    const all = (crashed: Crashed, scale: number): Parts[] =>
      crashed.crash.frames.map((_, i) => partsAt(crashed, i, scale));
    for (const found of sample) {
      for (const [head, scale] of [
        ['none', MIN_PLAYBACK_SCALE],
        ['crown', MIN_PLAYBACK_SCALE],
        ['crown', 10],
      ] as const) {
        const worn = wearing(found, head);
        expect(all(worn, scale), found.id).toEqual(all(unplanned(worn), scale));
      }
    }
  });
});

describe('the arms of a rider sliding down the track on their back', () => {
  it('stay beside the body and never reach behind it into the track', () => {
    const found = shown.at(-1);
    if (!found) throw new Error('no back slide');
    const f = riderRadius(SCALE) / SCALE;
    let lying = 0;
    let furthest = 0;
    found.parts.forEach((parts, i) => {
      const frame = found.crash.frames[i];
      if (!frame || frame.t < 1 || Math.abs(wrap(parts.torso.angle - Math.PI / 2)) > 50 * RAD) return;
      lying++;
      const front = { x: Math.cos(parts.torso.angle), y: Math.sin(parts.torso.angle) };
      for (const name of ARMS) {
        const { x, y, angle } = parts[name];
        const hand = {
          x: x + Math.sin(angle) * 56 * STANDING_UNIT * f - parts.torso.x,
          y: y - Math.cos(angle) * 56 * STANDING_UNIT * f - parts.torso.y,
        };
        furthest = Math.max(furthest, -(hand.x * front.x + hand.y * front.y) / (STANDING_UNIT * f));
      }
    });
    expect(lying).toBeGreaterThan(200);
    // the back of the torso is 64.5 art units from its middle, and the hand is 20 round
    expect(furthest).toBeLessThanOrEqual(45);
  });
});
