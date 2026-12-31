import { describe, expect, it } from 'vitest';
import { DEMO_TRACK, hopBonus, rideDraft } from '../../core';
import {
  clampCentre,
  CONFETTI_COUNT,
  CONFETTI_LIFE,
  confettiAt,
  cueAt,
  hopCueBonus,
  hopCueGold,
  hopCueSize,
  hopPath,
  HOP_CUE,
  HOP_CUE_MIN_BONUS,
  LANDED_CUE,
  PUFF_CIRCLES,
  PUFF_LIFE,
  puffAt,
  rnd,
  sampleAt,
  tiltedFit,
  cueSide,
  CUE_MIN_SHARE,
  SPEED_LINE,
  SPEED_LINES_FULL_SPEED,
  SPEED_LINES_MIN_SPEED,
  streakAt,
  trailDots,
  TRAIL_STEP_S,
  type CueFrame,
  type Disc,
  type Piece,
  type Streak,
} from './rideEffects';

const cue = (age: number, reduced = false): CueFrame | undefined => {
  const out: CueFrame = { alpha: 0, rise: 0, scale: 0 };
  return cueAt(age, 0.9, reduced, out) ? out : undefined;
};

describe('hop cue threshold', () => {
  it('names a hop worth the minimum or more', () => {
    const airtime = HOP_CUE_MIN_BONUS / 150;
    expect(hopBonus(airtime, 0)).toBe(HOP_CUE_MIN_BONUS);
    expect(hopCueBonus(airtime, 0)).toBe(HOP_CUE_MIN_BONUS);
  });

  it('names no hop worth less than the minimum', () => {
    expect(hopBonus(0.12, 0)).toBeLessThan(HOP_CUE_MIN_BONUS);
    expect(hopCueBonus(0.12, 0)).toBeUndefined();
  });

  it('counts the decay of later hops against the threshold', () => {
    expect(hopCueBonus(0.2, 0)).toBe(hopBonus(0.2, 0));
    expect(hopCueBonus(0.2, 3)).toBeUndefined();
  });
});

describe('cue constants', () => {
  it('has the agreed numbers', () => {
    expect(HOP_CUE).toEqual({ life: 0.9, minSize: 30, maxSize: 58, fullBonus: 150, goldBonus: 100 });
    expect(LANDED_CUE).toEqual({ life: 2.4, size: 58 });
    expect([PUFF_CIRCLES, PUFF_LIFE, CONFETTI_COUNT, CONFETTI_LIFE, HOP_CUE_MIN_BONUS]).toEqual([6, 0.45, 46, 1.7, 20]);
  });
});

describe('hop cue look', () => {
  it('grows from the smallest size at the threshold to the largest and stops there', () => {
    expect(hopCueSize(20)).toBe(30);
    expect(hopCueSize(100)).toBe(47);
    expect(hopCueSize(150)).toBe(58);
    expect(hopCueSize(500)).toBe(58);
    expect(hopCueSize(0)).toBe(30);
    expect(hopCueSize(60)).toBeGreaterThan(hopCueSize(30));
  });

  it('turns yellow from 100 points', () => {
    expect(hopCueGold(99)).toBe(false);
    expect(hopCueGold(100)).toBe(true);
  });

  it('keeps a wide cue inside the area and centres one that does not fit', () => {
    expect(clampCentre(5, 100, 0, 640)).toBe(50);
    expect(clampCentre(640, 100, 0, 640)).toBe(590);
    expect(clampCentre(300, 100, 0, 640)).toBe(300);
    expect(clampCentre(10, 700, 0, 640)).toBe(320);
  });
});

describe('cue timeline', () => {
  it('is absent before it is born and after its life', () => {
    expect(cue(-0.01)).toBeUndefined();
    expect(cue(0.91)).toBeUndefined();
  });

  it('pops in from half size, overshoots, then settles', () => {
    expect(cue(0)?.scale).toBeCloseTo(0.5);
    expect(cue(0.12)?.scale).toBeCloseTo(1.2);
    expect(cue(0.5)?.scale).toBe(1);
  });

  it('rises 26 px per second and fades only in the last quarter second', () => {
    expect(cue(0.5)?.rise).toBeCloseTo(13);
    expect(cue(0.5)?.alpha).toBe(1);
    expect(cue(0.775)?.alpha).toBeCloseTo(0.5);
    expect(cue(0.9)?.alpha).toBe(0);
  });

  it('shows without the pop under reduced motion', () => {
    expect(cue(0, true)?.scale).toBe(1);
    expect(cue(0.15, true)?.scale).toBe(1);
    expect(cue(0.5, true)?.rise).toBeCloseTo(13);
  });
});

describe('landing dust', () => {
  const at = (i: number, age: number): Disc | undefined => {
    const out: Disc = { x: 0, y: 0, radius: 0 };
    return puffAt(i, age, out) ? out : undefined;
  };

  it('lasts 0.45 s', () => {
    expect(at(0, 0)).toBeDefined();
    expect(at(0, 0.45)).toBeDefined();
    expect(at(0, 0.46)).toBeUndefined();
    expect(at(0, -0.01)).toBeUndefined();
  });

  it('spreads outwards symmetrically and shrinks', () => {
    const left = at(0, 0.2);
    const right = at(5, 0.2);
    expect(left?.x).toBeCloseTo(-(right?.x ?? 0));
    expect(at(2, 0.4)?.radius).toBeLessThan(at(2, 0.05)?.radius ?? 0);
  });

  it('starts every circle on the landing point', () => {
    for (let i = 0; i < 6; i++) expect(at(i, 0)?.x).toBeCloseTo(0);
  });
});

describe('confetti', () => {
  const at = (i: number, u: number): Piece | undefined => {
    const out: Piece = { x: 0, y: 0, angle: 0 };
    return confettiAt(i, u, out) ? out : undefined;
  };

  it('is the same for the same piece and time', () => {
    expect(at(7, 0.8)).toEqual(at(7, 0.8));
  });

  it('differs between pieces', () => {
    expect(at(1, 0.8)).not.toEqual(at(2, 0.8));
  });

  it('plays for 1.7 s only', () => {
    expect(at(0, 0)).toBeDefined();
    expect(at(0, 1.69)).toBeDefined();
    expect(at(0, 1.7)).toBeUndefined();
    expect(at(0, -0.1)).toBeUndefined();
  });

  it('flies up and out at first, then falls below where it started', () => {
    for (let i = 0; i < 46; i++) {
      expect(at(i, 0.25)?.y).toBeLessThan(0);
      expect(at(i, 1.69)?.y).toBeGreaterThan(at(i, 0.25)?.y ?? 0);
    }
  });

  it('draws from a seed without Math.random', () => {
    expect(rnd(3)).toBe(rnd(3));
    expect(rnd(3)).toBeGreaterThanOrEqual(0);
    expect(rnd(3)).toBeLessThan(1);
  });
});

describe('hop trail', () => {
  const ride = rideDraft({ pieces: DEMO_TRACK.pieces })?.ride;
  const hop = ride?.hops[0];
  if (!ride || !hop) throw new Error('expected a hop');
  const path = hopPath(ride, hop);

  it('lays no dots before take-off or from landing on', () => {
    expect(trailDots(hop, hop.takeoffT - 0.01, path.xs.length)).toBe(0);
    expect(trailDots(hop, hop.landingT, path.xs.length)).toBe(0);
  });

  it('lays one more dot every step while airborne, never more than the path holds', () => {
    expect(trailDots(hop, hop.takeoffT, path.xs.length)).toBe(1);
    expect(trailDots(hop, hop.takeoffT + 2 * TRAIL_STEP_S + 1e-6, path.xs.length)).toBe(Math.min(3, path.xs.length));
    expect(trailDots(hop, hop.landingT - 1e-6, path.xs.length)).toBeLessThanOrEqual(path.xs.length);
  });

  it('follows the rider from the take-off point to the landing point', () => {
    expect(path.xs).toHaveLength(path.ys.length);
    expect(path.xs[0]).toBeCloseTo(ride.samples.find((s) => s.t >= hop.takeoffT)?.x ?? NaN, 1);
    expect(path.landing.x).toBeGreaterThan(path.xs[0] ?? 0);
  });
});

describe('speed streaks', () => {
  const out = (): Streak => ({ x: 0, y: 0, length: 0, angle: 0 });

  it('starts where the gauge turns orange, 30 km/h', () => {
    expect(SPEED_LINES_MIN_SPEED * 3.6).toBeCloseTo(30, 9);
  });

  it('draws none at or below the minimum speed and four above it', () => {
    expect(streakAt(0, 1, SPEED_LINES_MIN_SPEED, 0, out())).toBe(false);
    expect(streakAt(0, 1, 0, 0, out())).toBe(false);
    expect(streakAt(3, 1, SPEED_LINES_MIN_SPEED + 0.1, 0, out())).toBe(true);
  });

  it('grows from 18 to 40 dp with speed and stops growing at full speed', () => {
    const s = out();
    streakAt(0, 0, SPEED_LINES_MIN_SPEED + 0.001, 0, s);
    expect(s.length).toBeCloseTo(SPEED_LINE.minLength, 1);
    streakAt(0, 0, SPEED_LINES_FULL_SPEED, 0, s);
    expect(s.length).toBe(SPEED_LINE.minLength + SPEED_LINE.extraLength);
    streakAt(0, 0, SPEED_LINES_FULL_SPEED + 10, 0, s);
    expect(s.length).toBe(40);
  });

  it('puts the streaks of a level rider 34 dp behind plus half the length, 14 dp above, 13 dp higher for each next', () => {
    const s = out();
    const v = SPEED_LINES_MIN_SPEED + 2;
    const length = 18 + 22 * 0.5;
    streakAt(0, 0, v, 0, s);
    expect(s.length).toBeCloseTo(length, 9);
    expect(s.x).toBeCloseTo(-(34 + length / 2), 9);
    expect(s.y).toBeCloseTo(-14, 9);
    expect(s.angle).toBeCloseTo(0, 9);
    streakAt(3, 0, v, 0, s);
    expect(s.x).toBeCloseTo(-(34 + 27 + 21 + length / 2), 9);
    expect(s.y).toBeCloseTo(-14 - 39, 9);
  });

  it('scrolls each streak by 260 dp a second within a 30 dp window', () => {
    const a = out();
    const b = out();
    const v = SPEED_LINES_MIN_SPEED + 2;
    streakAt(0, 0.05, v, 0, a);
    streakAt(0, 0.06, v, 0, b);
    expect(a.x - b.x).toBeCloseTo(2.6, 9);
    streakAt(0, 0.05 + 30 / 260, v, 0, b);
    expect(b.x).toBeCloseTo(a.x, 9);
    streakAt(1, 0, v, 0, a);
    streakAt(1, 0.0001, v, 0, b);
    expect(a.x - b.x).toBeCloseTo(0.026, 9);
  });

  it('offsets along the true perpendicular of the heading, level or climbing', () => {
    const s = out();
    const v = SPEED_LINES_MIN_SPEED + 2;
    for (const heading of [0, Math.PI / 4, -0.6, 1.2]) {
      for (let i = 0; i < 4; i++) {
        streakAt(i, 0.3, v, heading, s);
        const ux = Math.cos(heading);
        const uy = -Math.sin(heading);
        const behind = 34 + i * 9 + ((0.3 * 260 + i * 37) % 30) + s.length / 2;
        expect(-(s.x * ux + s.y * uy)).toBeCloseTo(behind, 9);
        expect(-s.x * uy + s.y * ux).toBeCloseTo(-14 - i * 13, 9);
        expect(s.angle).toBeCloseTo(-heading, 9);
      }
    }
  });

  it('trails behind and above a rider climbing at 45 degrees', () => {
    const s = out();
    streakAt(0, 0, 12, Math.PI / 4, s);
    expect(s.x).toBeLessThan(0);
    expect(s.y).toBeGreaterThan(0);
  });

  it('leaves the frame untouched when it draws nothing', () => {
    const s = { x: 1, y: 2, length: 3, angle: 4 };
    expect(streakAt(0, 0, SPEED_LINES_MIN_SPEED, 0, s)).toBe(false);
    expect(s).toEqual({ x: 1, y: 2, length: 3, angle: 4 });
  });

  it('slides the streaks along over time and repeats the same frame for the same moment', () => {
    const a = out();
    const b = out();
    const c = out();
    streakAt(1, 0.01, 12, 0, a);
    streakAt(1, 0.02, 12, 0, b);
    streakAt(1, 0.01, 12, 0, c);
    expect(b.x).not.toBe(a.x);
    expect(c).toEqual(a);
  });

  it('finds the sample in force at a time, the first before the ride and the last after it', () => {
    const samples = [0, 0.1, 0.2, 0.3].map((t) => ({ t, x: t, y: 0, speed: 1, heading: 0 }));
    expect(sampleAt(samples, -1)?.t).toBe(0);
    expect(sampleAt(samples, 0.15)?.t).toBe(0.1);
    expect(sampleAt(samples, 0.2)?.t).toBe(0.2);
    expect(sampleAt(samples, 9)?.t).toBe(0.3);
    expect(sampleAt([], 1)).toBeUndefined();
  });
});

describe('tiltedFit', () => {
  it('leaves nothing, and never a mirrored word, in an area with no room', () => {
    expect(tiltedFit(100, 40, -5, { left: 60, top: 0, right: 40, bottom: 300 })).toEqual({
      share: 0,
      width: 0,
      height: 0,
    });
  });
});

describe('cueSide with little room beside the head', () => {
  const area = { left: 0, top: 0, right: 640, bottom: 360 };
  // the head is at the top of the area, so no word fits above it
  const face = (left: number): typeof area => ({ left, top: 0, right: left + 40, bottom: 40 });
  const room = 100 * CUE_MIN_SHARE;

  it('keeps the word above when neither side has room for its smallest size', () => {
    expect(cueSide(1000, 40, 0, 320, 0, face(300), area)).toBe(0);
  });

  it.each([
    [1, room - 1 + 6, 1],
    [-1, 640 - 40 - 6 - room + 1, -1],
  ] as const)('does not leave the roomy side for one too tight, the side %i taken', (taken, left, roomy) => {
    expect(cueSide(100, 40, 0, left, 0, face(left), area, taken)).toBe(roomy);
  });
  it('keeps a word beside the head at a third of its size', () => {
    expect(cueSide(100, 40, 0, 320, 0, { left: 29, top: 0, right: 599, bottom: 40 }, area)).toBe(1);
  });
});
