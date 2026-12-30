import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOOK,
  groundYOf,
  MAX_PIECES,
  playbackAt,
  type DraftRun,
  type Look,
  type PieceKind,
  type Point,
  type Pose,
} from '../../core';
import { canAddPiece } from '../../core/draft';
import { levelContext } from '../../core/levels';
import { createRng } from '../../core/utils/rng';
import { SKINS } from '../../content/skins';
import { WORLDS } from '../../content/worlds';
import { paintedSpots, recordPaint } from '../lookArt/recordingContext';
import { riderArt, RIDER_ART, type Art } from '../riderArt';
import { lowGravityContext } from '../testFixtures';
import { cartFigureAt } from './cart';
import { prepareRide } from './prepareRide';
import { DRAW_ORDER, figureAt, rideMotion, riderRadius, STANDING_UNIT, type Figure } from './riderPose';
import { MAX_BUILD_SCALE, MIN_PLAYBACK_SCALE } from './view';

// the sweeps over whole flights take several seconds, and much longer beside the other suites on a busy machine
vi.setConfig({ testTimeout: 60_000 });

const SCALES = [MIN_PLAYBACK_SCALE, MAX_BUILD_SCALE];
const RATES = [60, 120];
const PHASES = [0.05, 0.25, 0.5, 0.75, 1];
const RANDOM_TRACKS_PER_LEVEL = 12;
// the quickest drop off the end of a slide found on any level
const SHORTEST: readonly PieceKind[] = ['curve-down', 'curve-down', 'straight'];

const landings = (): readonly DraftRun[] =>
  WORLDS.flatMap((world, w) =>
    world.levels.flatMap((level, l) => {
      const context = levelContext(world, level);
      const rng = createRng(1000 * w + l + 7);
      const random = Array.from({ length: RANDOM_TRACKS_PER_LEVEL }, () => {
        const wanted = 1 + Math.floor(rng() * level.budget);
        const pieces: PieceKind[] = [];
        while (pieces.length < wanted) {
          const options = context.pieces.filter((kind) => canAddPiece({ pieces }, kind, context));
          const piece = options[Math.floor(rng() * options.length)];
          if (!piece) break;
          pieces.push(piece);
        }
        return pieces;
      });
      const extra = level.id === 'w3-l02' ? [SHORTEST] : [];
      return [level.reference, ...random, ...extra].flatMap((pieces) => {
        const run = prepareRide({ pieces: [...pieces] }, context);
        return run?.ride.dismount?.result === 'landed' ? [run] : [];
      });
    }),
  );

const RUNS = landings();

const FLOATING: readonly DraftRun[] = (
  [
    ['straight'],
    ['curve-down'],
    ['curve-up'],
    ['bump'],
    ['curve-down', 'curve-down', 'straight'],
    ['curve-down', 'bump', 'curve-down', 'straight'],
    ['curve-up', 'curve-up', 'curve-up'],
    Array<PieceKind>(6).fill('straight'),
    Array<PieceKind>(MAX_PIECES).fill('straight'),
  ] satisfies PieceKind[][]
).map((pieces) => {
  const run = prepareRide({ pieces }, lowGravityContext());
  if (run?.ride.dismount?.result !== 'landed') throw new Error(`${pieces.join(' ')} does not land`);
  return run;
});

// the physics and slow start of the mine, whose flights drop more steeply past the end of a rail
const HEAVY: readonly DraftRun[] = ((): DraftRun[] => {
  const [world] = WORLDS;
  const level = world?.levels.at(-1);
  if (!world || !level) throw new Error('no level');
  const context = levelContext(world, {
    ...level,
    physics: { gravityScale: 1.5, frictionScale: 2, dragScale: 0.5 },
    start: { startHeadingDeg: -20, startSpeed: 0.5 },
  });
  const rng = createRng(31);
  const tracks = [
    'curve-up,curve-up,curve-up',
    'bump,curve-up,bump,curve-up,bump,curve-up',
    'bump,straight,curve-up,bump,straight,straight,bump,curve-up,bump,bump,curve-up',
  ].map((track) => track.split(',') as PieceKind[]);
  const kinds: readonly PieceKind[] = ['straight', 'curve-down', 'curve-up', 'bump'];
  for (let i = 0; i < 200; i++) {
    tracks.push(
      Array.from(
        { length: 1 + Math.floor(rng() * MAX_PIECES) },
        () => kinds[Math.floor(rng() * kinds.length)] ?? 'straight',
      ),
    );
  }
  return tracks.flatMap((pieces) => {
    const run = prepareRide({ pieces }, { ...context, pieces: kinds, budget: MAX_PIECES });
    return run?.ride.dismount?.result === 'landed' ? [run] : [];
  });
})();

// every sweep below runs once on a slide and once in a cart
let inCart = false;

const airtimeOf = ({ ride }: DraftRun): number => ride.dismount?.airtime ?? 0;

const drawer = (run: DraftRun, scale: number): ((t: number) => Figure) => {
  const { ride, nodes } = run;
  const input = { ride, crash: undefined, motion: rideMotion(ride), groundY: groundYOf(nodes) };
  const cart = inCart;
  return (t) => {
    const playback = playbackAt(ride, undefined, t, run.params.gravity);
    return cart ? cartFigureAt(input, nodes, playback, t, 0, scale) : figureAt(input, playback, t, 0, scale);
  };
};

const riderAtTime = ({ ride, params }: DraftRun, t: number): Point & { heading: number } => {
  const playback = playbackAt(ride, undefined, t, params.gravity);
  if (playback.phase !== 'ride') throw new Error('past the ride');
  return playback.rider;
};

/** Where an art-space point of a part lands in the world; art y is down. */
const onPart = (pose: Pose, x: number, y: number, unit: number): Point => ({
  x: pose.x + (x * Math.cos(pose.angle) + y * Math.sin(pose.angle)) * unit,
  y: pose.y + (x * Math.sin(pose.angle) - y * Math.cos(pose.angle)) * unit,
});

const numbers = (art: Art, pattern: RegExp): number[][] =>
  recordPaint(art.paint).flatMap(([, path]) => {
    const found = pattern.exec(path);
    return found ? [found.slice(1).map(Number)] : [];
  });

const unique = (rows: number[][]): number[][] => [...new Map(rows.map((row) => [row.join(), row])).values()];

const HANDS = /^E(-?\d+),(\d+),20,20,/;
const SHOES = /^M(-?\d+) (\d+) q0 -30/;
const HEADS = /^E(0),(0),100,100,/;
// a shoe's path starts at its heel, 74 units before its toe
const TO_SHOE_MIDDLE = 37;

type Name = 'torso' | 'head' | 'nearHand' | 'farHand' | 'nearShoe' | 'farShoe';
type Points = Readonly<Record<Name, Point>>;

const NAMES: readonly Name[] = ['torso', 'head', 'nearHand', 'farHand', 'nearShoe', 'farShoe'];

/** The same spots of the standing drawing of a look, as offsets from the feet in art units, y up. */
const standingArt = (look: Look): Points => {
  const art = riderArt(look).standing;
  const up = (x: number, y: number): Point => ({ x, y: art.pivotY - y });
  const hands = unique(numbers(art, HANDS)).sort(([a = 0], [b = 0]) => b - a);
  const shoes = unique(numbers(art, SHOES)).sort(([a = 0], [b = 0]) => a - b);
  const [head] = numbers(art, HEADS);
  const [near, far] = hands;
  const [left, right] = shoes;
  if (!head || !near || !far || !left || !right) throw new Error('the standing art has changed');
  const shoe = ([x = 0, sole = 0]: number[]): Point => up(x + TO_SHOE_MIDDLE, sole);
  return {
    torso: up(0, 171),
    head: up(0, 0),
    nearHand: up(near[0] ?? 0, near[1] ?? 0),
    farHand: up(far[0] ?? 0, far[1] ?? 0),
    nearShoe: shoe(left),
    farShoe: shoe(right),
  };
};

const pointsOf = (figure: Figure, scale: number, look: Look = DEFAULT_LOOK): Points => {
  const f = riderRadius(scale) / scale;
  const unit = STANDING_UNIT * f;
  if (figure.kind === 'standing') {
    const art = standingArt(look);
    const at = ({ x, y }: Point): Point => ({ x: figure.at.x + x * unit, y: figure.at.y + y * unit });
    return Object.fromEntries(NAMES.map((name) => [name, at(art[name])])) as Record<Name, Point>;
  }
  const { parts } = figure;
  const farLeg = figure.kind === 'seated' ? figure.landing?.farLeg : undefined;
  const [hand] = numbers(riderArt(look).arm, HANDS);
  const [shoe] = numbers(riderArt(look).leg, /^M(-32) (89) q0 -30/);
  if (!hand || !shoe) throw new Error('the part art has changed');
  const [, handDown = 0] = hand;
  const [shoeX = 0, sole = 0] = shoe;
  return {
    torso: parts.torso,
    head: parts.head,
    nearHand: onPart(parts.arm, 0, handDown, unit),
    farHand: onPart(parts.arm2, 0, handDown, unit),
    nearShoe: onPart(parts.leg, shoeX + TO_SHOE_MIDDLE, sole, unit),
    farShoe: farLeg ? onPart(farLeg, shoeX + TO_SHOE_MIDDLE, sole, unit) : onPart(parts.leg, 25, 76, unit),
  };
};

// reading a drawing back is slow, and it is asked for at every frame of every flight
const LEG_SPOTS = { both: paintedSpots(RIDER_ART.leg.paint), one: paintedSpots(RIDER_ART.legSingle.paint) };

const lowestSole = (figure: Figure, scale: number): number => {
  if (figure.kind !== 'seated') throw new Error('not seated');
  const unit = STANDING_UNIT * (riderRadius(scale) / scale);
  const legs = figure.landing
    ? [figure.landing.farLeg, figure.parts.leg].map((pose) => [pose, LEG_SPOTS.one] as const)
    : [[figure.parts.leg, LEG_SPOTS.both] as const];
  return Math.min(
    ...legs.flatMap(([pose, spots]) => spots.map(({ x, y, r }) => onPart(pose, x, y, unit).y - r * unit)),
  );
};

/** dp between each spot in the frame `before` touchdown, moved along with the rider, and in the standing figure. */
const swapGap = (run: DraftRun, scale: number, before: number, look: Look = DEFAULT_LOOK): Points => {
  const draw = drawer(run, scale);
  const t = run.ride.time - before;
  const last = run.ride.samples.at(-1);
  if (!last) throw new Error('no samples');
  const rider = riderAtTime(run, t);
  const seated = pointsOf(draw(t), scale, look);
  const standing = pointsOf(draw(run.ride.time), scale, look);
  return Object.fromEntries(
    NAMES.map((name) => [
      name,
      {
        x: (standing[name].x - last.x - (seated[name].x - rider.x)) * scale,
        y: (standing[name].y - last.y - (seated[name].y - rider.y)) * scale,
      },
    ]),
  ) as Record<Name, Point>;
};

const expectWithin = (gap: Points, dp: number, label: string): void => {
  for (const name of NAMES) expect(Math.hypot(gap[name].x, gap[name].y), `${name} ${label}`).toBeLessThanOrEqual(dp);
};

/** Every frame of the flight, at both rates and several frame timings. */
const flightFrames = (run: DraftRun, rate: number, phase: number): number[] => {
  const from = run.ride.time - airtimeOf(run);
  const count = Math.ceil(airtimeOf(run) * rate);
  return Array.from({ length: count }, (_, i) => from + (i + phase) / rate).filter((t) => t < run.ride.time);
};

// Per frame step while falling, along the flight: how fast a spot may go back (dp/s) and how slow it may get (share of
// the rider's speed). Raising the arms and swinging the legs under the body go against the flight, so only the torso
// and head never turn back. The bounds are the measured worst, rounded outwards.
const LIMITS: Readonly<Record<Exclude<Name, 'farHand'>, { back: number; slowest: number }>> = {
  torso: { back: 0, slowest: 0.4 },
  head: { back: 0, slowest: 0.25 },
  farShoe: { back: 10, slowest: 0.2 },
  nearShoe: { back: 110, slowest: 0.15 },
  nearHand: { back: 110, slowest: 0.2 },
};

interface Turns {
  readonly worst: ReadonlyMap<Name, { back: number; slowest: number }>;
  readonly soleRise: number;
}

/** How far each spot turns back (dp/s) and slows (share of the rider) while the rider gets up, and the soles' rise. */
const turnsBack = (runs: readonly DraftRun[]): Turns => {
  const worst = new Map<Name, { back: number; slowest: number }>(
    NAMES.map((name) => [name, { back: 0, slowest: Number.POSITIVE_INFINITY }]),
  );
  let soleRise = 0;
  for (const run of runs) {
    const from = run.ride.time - Math.min(0.4, airtimeOf(run));
    for (const scale of SCALES) {
      const draw = drawer(run, scale);
      for (const rate of RATES) {
        let before: { rider: Point; points: Points; sole: number } | undefined;
        for (const t of flightFrames(run, rate, 0.5).filter((time) => time >= from)) {
          const rider = riderAtTime(run, t);
          const figure = draw(t);
          const now = { rider, points: pointsOf(figure, scale), sole: lowestSole(figure, scale) };
          const speed = before ? Math.hypot(rider.x - before.rider.x, rider.y - before.rider.y) : 0;
          if (before && speed > 0 && rider.heading < -0.05) {
            soleRise = Math.max(soleRise, (now.sole - before.sole) * scale);
            for (const name of NAMES) {
              const dx = now.points[name].x - before.points[name].x;
              const dy = now.points[name].y - before.points[name].y;
              const seen = worst.get(name);
              if (!seen) continue;
              const along = dx * Math.cos(rider.heading) + dy * Math.sin(rider.heading);
              seen.back = Math.max(seen.back, -along * scale * rate);
              seen.slowest = Math.min(seen.slowest, Math.hypot(dx, dy) / speed);
            }
          }
          before = now;
        }
      }
    }
  }
  return { worst, soleRise };
};

describe('the landings tried', () => {
  it('cover all worlds, the shortest flight and long ones', () => {
    const airtimes = RUNS.map(airtimeOf);
    expect(RUNS.length).toBeGreaterThan(100);
    expect(Math.min(...airtimes)).toBeLessThan(0.14);
    expect(Math.max(...airtimes)).toBeGreaterThan(0.4);
  });

  it('cover short and long flights in low gravity', () => {
    const airtimes = FLOATING.map(airtimeOf);
    expect(Math.min(...airtimes)).toBeLessThan(0.3);
    expect(Math.max(...airtimes)).toBeGreaterThan(1);
  });
});

describe.each([
  ['on a slide', false],
  ['out of a cart', true],
])('%s', (_name, cart) => {
  beforeAll(() => {
    inCart = cart;
  });

  describe.each([
    ['normal gravity', RUNS],
    ['low gravity', FLOATING],
    ['the gravity of the mine', HEAVY],
  ])('landing on the feet in %s', (_gravity, runs) => {
    it('shows the standing pose at the instant of touchdown', () => {
      for (const [i, run] of runs.entries()) {
        for (const scale of SCALES) expectWithin(swapGap(run, scale, 1e-9), 3, `run ${String(i)}`);
      }
    });

    it('shows it already in the last frame of the flight, at 60 and 120 fps', () => {
      for (const run of runs) {
        for (const scale of SCALES) {
          for (const rate of RATES) {
            for (const phase of PHASES) expectWithin(swapGap(run, scale, phase / rate), 3, String(phase / rate));
          }
        }
      }
    });

    const slot = (name: string): string[] => SKINS.filter((skin) => skin.slot === name).map((skin) => skin.id);
    const looks = slot('head').flatMap((head) =>
      slot('top').flatMap((top) => slot('hair').map((hair): Look => ({ ...DEFAULT_LOOK, head, top, hair }))),
    );

    it('matches the hands, shoes and head of the standing art in every look', () => {
      const [run] = runs;
      if (!run) throw new Error('no landing');
      for (const look of looks) {
        const label = [look.head, look.top, look.hair].join(' ');
        expectWithin(swapGap(run, MAX_BUILD_SCALE, 1e-9, look), 1, label);
        const arts = riderArt(look);
        const [head] = numbers(arts.head, HEADS);
        expect(head, label).toBeDefined();
        const faceOf = recordPaint(arts.head.paint).map((op) => op.join(' '));
        const standing = recordPaint(arts.standing.paint).map((op) => op.join(' '));
        // the whole head drawing, hat included, is painted the same on the standing figure
        expect(standing.join('\n'), label).toContain(faceOf.slice(-8).join('\n'));
      }
    });

    it('grows the head steadily to the size of the standing one', () => {
      const standingUnits = STANDING_UNIT / RIDER_ART.head.unit;
      for (const run of runs) {
        const draw = drawer(run, MAX_BUILD_SCALE);
        let before = 1;
        for (const t of flightFrames(run, 120, 0.5)) {
          const figure = draw(t);
          if (figure.kind !== 'seated') throw new Error('not seated');
          const scale = figure.landing?.headScale ?? 1;
          expect(scale).toBeGreaterThanOrEqual(before - 1e-9);
          before = scale;
        }
        expect(before).toBeCloseTo(standingUnits, 9);
      }
    });

    it('gets the rider up a little at a time, with no snap anywhere in the flight', () => {
      // the measured worst a frame at each rate, the flight left out, rounded outwards: dp, radians and head scale
      const LIMITS = {
        60: { torso: 4.5, head: 6.5, nearHand: 13.5, nearShoe: 11.5, farShoe: 11.5, legAngle: 0.35, headScale: 0.08 },
        120: { torso: 2.5, head: 3.5, nearHand: 7, nearShoe: 6, farShoe: 6, legAngle: 0.18, headScale: 0.04 },
      } as const;
      for (const rate of [60, 120] as const) {
        const worst = { torso: 0, head: 0, nearHand: 0, nearShoe: 0, farShoe: 0, legAngle: 0, headScale: 0 };
        for (const run of runs) {
          for (const scale of SCALES) {
            const draw = drawer(run, scale);
            for (const phase of PHASES) {
              let before: { rider: Point; points: Points; legAngle: number; headScale: number } | undefined;
              for (const t of flightFrames(run, rate, phase - 0.02)) {
                const figure = draw(t);
                if (figure.kind !== 'seated') throw new Error('not seated');
                const now = {
                  rider: riderAtTime(run, t),
                  points: pointsOf(figure, scale),
                  legAngle: figure.parts.leg.angle,
                  headScale: figure.landing?.headScale ?? 1,
                };
                if (before) {
                  for (const name of ['torso', 'head', 'nearHand', 'nearShoe', 'farShoe'] as const) {
                    const dx = now.points[name].x - now.rider.x - (before.points[name].x - before.rider.x);
                    const dy = now.points[name].y - now.rider.y - (before.points[name].y - before.rider.y);
                    worst[name] = Math.max(worst[name], Math.hypot(dx, dy) * scale);
                  }
                  worst.legAngle = Math.max(worst.legAngle, Math.abs(now.legAngle - before.legAngle));
                  worst.headScale = Math.max(worst.headScale, Math.abs(now.headScale - before.headScale));
                }
                before = now;
              }
            }
          }
        }
        // the mine's steeper drop swings the legs faster, on a slide too; each limit is that one's measured worst
        const steeper = {
          slide: {
            60: { nearShoe: 17.1, farShoe: 16.4, legAngle: 0.52 },
            120: { nearShoe: 8.7, farShoe: 8.3, legAngle: 0.27 },
          },
          cart: {
            60: { nearShoe: 17.6, farShoe: 17, legAngle: 0.52 },
            120: { nearShoe: 8.9, farShoe: 8.6, legAngle: 0.27 },
          },
        }[inCart ? 'cart' : 'slide'][rate];
        const limits = runs === HEAVY ? { ...LIMITS[rate], ...steeper } : LIMITS[rate];
        for (const [name, limit] of Object.entries(limits) as [keyof typeof worst, number][]) {
          expect(worst[name], `${name} at ${String(rate)} fps`).toBeLessThanOrEqual(limit);
        }
      }
    });

    it('keeps the soles clear of the ground all through the flight, so they touch it only at the change', () => {
      for (const run of runs) {
        const groundY = groundYOf(run.nodes);
        for (const scale of SCALES) {
          const draw = drawer(run, scale);
          for (const rate of RATES) {
            for (const phase of PHASES) {
              for (const t of flightFrames(run, rate, phase - 0.05)) {
                expect(lowestSole(draw(t), scale), `at ${String(t - run.ride.time)}`).toBeGreaterThan(groundY);
              }
            }
          }
          expect(draw(run.ride.time)).toMatchObject({
            kind: 'standing',
            at: { y: expect.closeTo(groundY, 9) as number },
          });
        }
      }
    });

    it('keeps the torso and head falling while the rider gets up, and bounds how far hands and shoes turn back', () => {
      const { worst, soleRise } = turnsBack(runs);
      for (const name of NAMES) {
        // the far hand sweeps right round the body; only the speed of that is held, below
        if (name === 'farHand') continue;
        expect(worst.get(name)?.back, name).toBeLessThanOrEqual(LIMITS[name].back);
        expect(worst.get(name)?.slowest, name).toBeGreaterThanOrEqual(LIMITS[name].slowest);
      }
      // dp a frame: the soles may be drawn up this little as the flight steepens
      expect(soleRise).toBeLessThanOrEqual(0.5);
    });

    it('raises the far hand evenly, from the takeoff to the touchdown', () => {
      let short = 0;
      let long = 0;
      for (const run of runs) {
        const airtime = airtimeOf(run);
        for (const scale of SCALES) {
          const draw = drawer(run, scale);
          for (const phase of PHASES) {
            let before: Point | undefined;
            // from the last frame on the slide on
            for (let t = run.ride.time - airtime + (phase - 1) / 60; t < run.ride.time; t += 1 / 60) {
              const rider = riderAtTime(run, t);
              const hand = pointsOf(draw(t), scale).farHand;
              const now = { x: hand.x - rider.x, y: hand.y - rider.y };
              if (before) {
                const step = Math.hypot(now.x - before.x, now.y - before.y) * scale;
                if (airtime > 0.3) long = Math.max(long, step);
                else short = Math.max(short, step);
              }
              before = now;
            }
          }
        }
      }
      // dp a frame at 60 fps, the flight left out; a short drop has to hurry to be up at the touchdown
      expect(long).toBeLessThanOrEqual(8.5);
      expect(short).toBeLessThanOrEqual(18);
    });

    it('keeps every part above the ground all through the flight', () => {
      const parts = DRAW_ORDER.filter((name) => name !== 'leg').map(
        (name) => [name, RIDER_ART[name], paintedSpots(RIDER_ART[name].paint)] as const,
      );
      for (const run of runs) {
        const groundY = groundYOf(run.nodes);
        for (const scale of SCALES) {
          const draw = drawer(run, scale);
          const f = riderRadius(scale) / scale;
          for (const t of flightFrames(run, 60, 0.3)) {
            const figure = draw(t);
            if (figure.kind !== 'seated') throw new Error('not seated');
            let lowest = Number.POSITIVE_INFINITY;
            for (const [name, art, spots] of parts) {
              const unit = art.unit * f * (name === 'head' ? (figure.landing?.headScale ?? 1) : 1);
              for (const { x, y, r } of spots) {
                lowest = Math.min(lowest, onPart(figure.parts[name], x, y, unit).y - r * unit);
              }
            }
            expect(lowest, `at ${String(t - run.ride.time)}`).toBeGreaterThan(groundY);
          }
        }
      }
    });

    it('keeps the legs from showing above or behind the body', () => {
      const spots = paintedSpots(RIDER_ART.legSingle.paint);
      for (const run of runs) {
        for (const scale of SCALES) {
          const unit = STANDING_UNIT * (riderRadius(scale) / scale);
          const draw = drawer(run, scale);
          for (const t of flightFrames(run, 60, 0.5)) {
            const figure = draw(t);
            if (figure.kind !== 'seated' || !figure.landing) continue;
            const { torso, leg } = figure.parts;
            for (const pose of [leg, figure.landing.farLeg]) {
              for (const { x, y, r } of spots) {
                const at = onPart(pose, x, y, unit);
                const [dx, dy] = [(at.x - torso.x) / unit, (at.y - torso.y) / unit];
                const across = dx * Math.cos(torso.angle) + dy * Math.sin(torso.angle);
                const along = dy * Math.cos(torso.angle) - dx * Math.sin(torso.angle);
                // a leg held out in front is how the rider sits
                if (along <= 0 || across >= 0) continue;
                // past the outline of the body: a pill of radius 64.5 around a segment 72 long
                const outside = Math.hypot(across, along - Math.min(36, along)) + r - 64.5;
                expect(outside * unit * scale).toBeLessThanOrEqual(1);
              }
            }
          }
        }
      }
    });
  });

  /** Every track of up to four pieces that lands after a short flight, once for each set of physics. */
  const shortFlights = (): readonly DraftRun[] => {
    const found = new Map<string, DraftRun>();
    for (const world of WORLDS) {
      for (const level of world.levels) {
        const context = levelContext(world, level);
        const pieces: PieceKind[] = [];
        const visit = (): void => {
          for (const kind of context.pieces) {
            if (!canAddPiece({ pieces }, kind, context)) continue;
            pieces.push(kind);
            const run = prepareRide({ pieces: [...pieces] }, context);
            if (run?.ride.dismount?.result === 'landed' && airtimeOf(run) < 0.6) {
              found.set(JSON.stringify([run.params, context.start, pieces]), run);
            }
            if (pieces.length < Math.min(level.budget, 4)) visit();
            pieces.pop();
          }
        };
        visit();
      }
    }
    return [...found.values()];
  };

  describe('the far shoe after a short flight', () => {
    it('does not slide back on a low drop in the second world', () => {
      const [world] = WORLDS.filter(({ id }) => id === 'w2');
      const level = world?.levels.find(({ id }) => id === 'w2-l01');
      if (!world || !level) throw new Error('no w2-l01');
      const run = prepareRide({ pieces: ['curve-up', 'curve-up', 'bump', 'curve-up'] }, levelContext(world, level));
      if (run?.ride.dismount?.result !== 'landed') throw new Error('does not land');
      const { worst, soleRise } = turnsBack([run]);
      expect(worst.get('farShoe')?.back).toBeLessThanOrEqual(LIMITS.farShoe.back);
      expect(soleRise).toBeLessThanOrEqual(0.5);
    });

    it('does not slide back on any track of up to four pieces, in any world', () => {
      const runs = shortFlights();
      expect(runs.length).toBeGreaterThan(100);
      const { worst, soleRise } = turnsBack(runs);
      expect(worst.get('farShoe')?.back).toBeLessThanOrEqual(LIMITS.farShoe.back);
      expect(soleRise).toBeLessThanOrEqual(0.5);
    });
  });

  describe('the soles after a long flight', () => {
    it('stay up where they met the ground, not sunk as after a short one', () => {
      const [world] = WORLDS.filter(({ id }) => id === 'w4');
      const level = world?.levels.find(({ id }) => id === 'w4-l03');
      if (!world || !level) throw new Error('no w4-l03');
      const pieces: PieceKind[] = ['curve-up', 'bump', 'bump', 'bump', 'bump', 'straight'];
      const run = prepareRide({ pieces }, levelContext(world, level));
      if (run?.ride.dismount?.result !== 'landed') throw new Error('does not land');
      expect(airtimeOf(run)).toBeGreaterThan(0.6);
      const figure = drawer(run, MAX_BUILD_SCALE)(run.ride.time - 0.1);
      const height = (lowestSole(figure, MAX_BUILD_SCALE) - groundYOf(run.nodes)) * MAX_BUILD_SCALE;
      expect(height).toBeCloseTo(12.3, 0);
    });
  });
});
