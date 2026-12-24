import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_TRACK,
  rideDraft,
  SLOWMO_SPEED,
  SLOWMO_WINDOW,
  type PieceKind,
  type Ragdoll,
  type RideResult,
} from '../core';
import { getLocale, setLocale, type Locale } from './locale';
import { RideEffects, type EffectsFrame } from './rideEffects';
import { STRINGS } from './strings';
import {
  CONFETTI_COUNT,
  hopCueBonus,
  hopCueGold,
  hopCueSize,
  hopPath,
  impactOf,
  PUFF_CIRCLES,
} from './utils/rideEffects';

vi.mock('phaser', () => ({}));
const baked = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock('./canvasTexture', () => ({
  sceneKey: (_scene: unknown, name: string): string => `ride:${name}`,
  addCanvasTexture: (_scene: unknown, key: string): void => {
    baked.keys.push(key);
  },
}));

class Sprite {
  visible = false;
  texture = '';
  alpha = 1;
  scale = 1;
  angle = 0;
  x = 0;
  y = 0;
  constructor(readonly start: string) {
    this.texture = start;
  }
  setTint(): this {
    return this;
  }
  setScale(scale: number): this {
    this.scale = scale;
    return this;
  }
  setDepth(): this {
    return this;
  }
  setAngle(angle: number): this {
    this.angle = angle;
    return this;
  }
  setRotation(): this {
    return this;
  }
  setAlpha(alpha: number): this {
    this.alpha = alpha;
    return this;
  }
  setVisible(visible: boolean): this {
    this.visible = visible;
    return this;
  }
  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }
  setTexture(texture: string): this {
    this.texture = texture;
    return this;
  }
  destroy = vi.fn();
}

const BOUNDS = { left: 0, top: 0, right: 640, bottom: 360 };
const view = {
  scale: 40,
  toScreen: ({ x, y }: { x: number; y: number }): { x: number; y: number } => ({ x: 100 + x * 40, y: 300 - y * 40 }),
};

const setup = (): { effects: RideEffects; sprites: Sprite[]; removed: string[] } => {
  const sprites: Sprite[] = [];
  const removed: string[] = [];
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale: { zoom: 1 },
    textures: { remove: (key: string): void => void removed.push(key) },
    add: {
      image: (_x: number, _y: number, key: string): Sprite => {
        const sprite = new Sprite(key);
        sprites.push(sprite);
        return sprite;
      },
    },
  };
  return { effects: new RideEffects(scene as never), sprites, removed };
};

const landed = rideDraft({ pieces: ['straight'] })?.ride;
const hopped = rideDraft({ pieces: DEMO_TRACK.pieces })?.ride;
if (!landed || !hopped) throw new Error('expected rides');
const hop = hopped.hops.find((h, i) => hopCueBonus(h.airtime, i) !== undefined);
if (!hop) throw new Error('expected a hop worth a cue');
const hopIndex = hopped.hops.indexOf(hop);
const hopBonusShown = hopCueBonus(hop.airtime, hopIndex) ?? 0;
const crashed = rideDraft({
  pieces: ['straight', 'straight', 'straight', 'straight', 'curve-down', 'straight'],
})?.ride;
const runOf = (...pieces: PieceKind[]): NonNullable<ReturnType<typeof rideDraft>> => {
  const run = rideDraft({ pieces });
  if (!run?.crash) throw new Error('expected a ride that falls');
  return run;
};
const FLEW = runOf('straight', 'straight', 'straight', 'straight', 'straight', 'curve-down');
const FELL_AT_FINISH = runOf('straight', 'straight', 'straight', 'straight', 'straight', 'curve-up');

const frame = (ride: RideResult, clock: number, reducedMotion = false, crash?: Ragdoll): EffectsFrame => ({
  ride,
  crash,
  clock,
  view,
  bounds: BOUNDS,
  reducedMotion,
});

const visible = (sprites: readonly Sprite[], from: number, count: number): number =>
  sprites.slice(from, from + count).filter((s) => s.visible).length;

// pools are created in this order: dust, trail, confetti, then the three cues: hop, end of the ride, impact
const DUST = { from: 0, count: 3 * PUFF_CIRCLES };
const TRAIL = { from: DUST.count, count: 48 };
const CONFETTI = { from: DUST.count + TRAIL.count, count: CONFETTI_COUNT };
const CUES = DUST.count + TRAIL.count + CONFETTI_COUNT;

beforeEach(() => {
  baked.keys.length = 0;
  vi.stubGlobal('document', {
    createElement: (): object => ({
      getContext: (): object => ({ measureText: (): object => ({ width: 120 }), font: '' }),
    }),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLocale('pl');
});

describe('RideEffects', () => {
  it('shows nothing when there is no ride frame', () => {
    const { effects, sprites } = setup();
    effects.warm();
    effects.update(undefined);
    expect(sprites.every((s) => !s.visible)).toBe(true);
  });

  it('lays the trail only while a hop is airborne and puts dust where it lands', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, hop.takeoffT + 0.1));
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBeGreaterThan(1);
    expect(visible(sprites, DUST.from, DUST.count)).toBe(0);
    effects.update(frame(hopped, hop.landingT + 0.1));
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBe(0);
    expect(visible(sprites, DUST.from, DUST.count)).toBe(PUFF_CIRCLES);
    const later = hop.landingT + 0.6;
    const landings = [
      ...hopped.hops.map((h) => h.landingT),
      ...(hopped.dismount?.result === 'landed' ? [hopped.time] : []),
    ];
    const fresh = landings.filter((t) => later - t >= 0 && later - t <= 0.45).length;
    effects.update(frame(hopped, later));
    expect(visible(sprites, DUST.from, DUST.count)).toBe(fresh * PUFF_CIRCLES);
  });

  it('floats a cue for a hop worth naming and bakes its text before the hop', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, 0));
    const index = hopped.hops.indexOf(hop);
    const bonus = hopCueBonus(hop.airtime, index) ?? 0;
    expect(baked.keys.some((key) => key.includes(STRINGS.hopCue(bonus)))).toBe(true);
    const count = baked.keys.length;
    effects.update(frame(hopped, hop.landingT + 0.3));
    expect(sprites[CUES]?.visible).toBe(true);
    expect(sprites[CUES]?.texture).toContain(STRINGS.hopCue(bonus));
    expect(baked.keys).toHaveLength(count);
    effects.update(frame(hopped, hop.landingT + 0.95));
    expect(sprites[CUES]?.visible).toBe(false);
  });

  it('keeps the cue inside the area at the edge of the screen', () => {
    const { effects, sprites } = setup();
    const edge = { ...view, toScreen: (): { x: number; y: number } => ({ x: 2, y: 5 }) };
    effects.update({ ...frame(hopped, hop.landingT + 0.3), view: edge });
    const cue = sprites[CUES];
    expect(cue?.x).toBeGreaterThan(0);
    expect(cue?.y).toBeGreaterThan(0);
  });

  it('plays the confetti once, from the landing, and not after its time', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time - 0.1));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(0);
    effects.update(frame(landed, landed.time + 0.5));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(46);
    effects.update(frame(landed, landed.time + 1.71));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(0);
  });

  it('shows the same confetti frame again on a redraw of the same moment', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.5));
    const first = sprites.slice(CONFETTI.from, CONFETTI.from + 3).map((s) => [s.x, s.y]);
    effects.update(frame(landed, landed.time + 0.5));
    expect(sprites.slice(CONFETTI.from, CONFETTI.from + 3).map((s) => [s.x, s.y])).toEqual(first);
  });

  it('plays the confetti again for the next ride', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 2.7));
    effects.update(frame({ ...landed }, landed.time + 0.5));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(46);
  });

  it('shows no confetti under reduced motion but still shows the landing dust and cue', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.2, true));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(0);
    expect(visible(sprites, DUST.from, DUST.count)).toBe(PUFF_CIRCLES);
    expect(sprites[CUES + 1]?.visible).toBe(true);
  });

  it('puts the finish cue on the landed rider and bakes it in the finish colour', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.3));
    expect(sprites[CUES + 1]?.texture).toContain(STRINGS.dismountCue(50));
    expect(sprites[CUES + 1]?.texture).toContain('|gold');
  });

  it('frees its textures when destroyed', () => {
    const { effects, removed } = setup();
    effects.update(frame(landed, 0));
    effects.destroy();
    expect(removed).toEqual(expect.arrayContaining(['ride:effects:disc', 'ride:effects:piece']));
    expect(removed.some((key) => key.includes('cue:'))).toBe(true);
  });

  it('hides the confetti, dust and finish cue when the ride is left while they play', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.2));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(46);
    expect(visible(sprites, DUST.from, DUST.count)).toBe(6);
    expect(sprites[CUES + 1]?.visible).toBe(true);
    effects.update(undefined);
    expect(sprites.every((s) => !s.visible)).toBe(true);
  });

  it('hides the trail and the hop cue when the ride is left while they play', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, hop.takeoffT + 0.1));
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBeGreaterThan(0);
    effects.update(frame(hopped, hop.landingT + 0.3));
    expect(sprites[CUES]?.visible).toBe(true);
    effects.update(undefined);
    expect(sprites.every((s) => !s.visible)).toBe(true);
  });

  it('clamps the cue inside the safe area on every side', () => {
    const { effects, sprites } = setup();
    const safe = { left: 30, top: 20, right: 610, bottom: 340 };
    const at = (x: number, y: number): Sprite | undefined => {
      effects.update({
        ...frame(hopped, hop.landingT + 0.3),
        bounds: safe,
        view: { ...view, toScreen: () => ({ x, y }) },
      });
      return sprites[CUES];
    };
    const half = 60;
    expect(at(2, 400)?.x).toBeGreaterThanOrEqual(safe.left + half);
    expect(at(638, 400)?.x).toBeLessThanOrEqual(safe.right - half);
    expect(at(320, 0)?.y).toBeGreaterThanOrEqual(safe.top);
    expect(at(320, 5000)?.y).toBeLessThanOrEqual(safe.bottom);
  });

  it('puts the hop cue above the landing point of the rider', () => {
    const { effects, sprites } = setup();
    const { landing } = hopPath(hopped, hop);
    const placed = {
      ...view,
      toScreen: (): { x: number; y: number } => ({ x: 300 - landing.x * 40, y: 250 + landing.y * 40 }),
    };
    effects.update({ ...frame(hopped, hop.landingT + 0.3), view: placed });
    expect(sprites[CUES]?.x).toBeCloseTo(300);
    expect(sprites[CUES]?.y).toBeLessThan(250);
  });

  it('tilts both cues five degrees', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, 0));
    expect(sprites[CUES]?.angle).toBe(-5);
    expect(sprites[CUES + 1]?.angle).toBe(-5);
  });

  it('pops the cue in from a smaller scale, and not under reduced motion', () => {
    const popped = setup();
    popped.effects.update(frame(hopped, hop.landingT));
    const reduced = setup();
    reduced.effects.update(frame(hopped, hop.landingT, true));
    expect(popped.sprites[CUES]?.scale).toBeCloseTo(0.5);
    expect(reduced.sprites[CUES]?.scale).toBe(1);
    popped.effects.update(frame(hopped, hop.landingT + 0.5));
    expect(popped.sprites[CUES]?.scale).toBe(1);
  });

  it('fades the cue out and keeps it opaque while it floats', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, hop.landingT + 0.3));
    expect(sprites[CUES]?.alpha).toBe(1);
    effects.update(frame(hopped, hop.landingT + 0.8));
    expect(sprites[CUES]?.alpha).toBeGreaterThan(0);
    expect(sprites[CUES]?.alpha).toBeLessThan(1);
  });

  it('bakes the hop cue at the size and colour of its bonus', () => {
    const { effects } = setup();
    effects.update(frame(hopped, 0));
    const size = hopCueSize(hopBonusShown);
    const gold = hopCueGold(hopBonusShown);
    expect(baked.keys).toContain(
      `ride:effects:cue:${STRINGS.hopCue(hopBonusShown)}|${String(size)}|${gold ? 'gold' : 'white'}`,
    );
  });

  it('bakes the finish cue at the landed size, in yellow, and lives for 2.4 s', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, 0));
    expect(baked.keys).toContain(`ride:effects:cue:${STRINGS.dismountCue(50)}|58|gold`);
    effects.update(frame(landed, landed.time + 2.35));
    expect(sprites[CUES + 1]?.visible).toBe(true);
    effects.update(frame(landed, landed.time + 2.45));
    expect(sprites[CUES + 1]?.visible).toBe(false);
  });

  it('ends the landing dust at 0.45 s and shows six circles', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.44));
    expect(visible(sprites, DUST.from, DUST.count)).toBe(6);
    effects.update(frame(landed, landed.time + 0.46));
    expect(visible(sprites, DUST.from, DUST.count)).toBe(0);
  });

  it('says "Wywrotka!" in white at the start of a fall off the track and not for long', () => {
    const { effects, sprites } = setup();
    expect(FLEW.ride.dismount).toBeUndefined();
    effects.update(frame(FLEW.ride, FLEW.ride.time + 0.3, false, FLEW.crash));
    expect(sprites[CUES + 1]?.visible).toBe(true);
    expect(sprites[CUES + 1]?.texture).toContain(`${STRINGS.fellCue}|54|white`);
    effects.update(frame(FLEW.ride, FLEW.ride.time + 1.45, false, FLEW.crash));
    expect(sprites[CUES + 1]?.visible).toBe(true);
    effects.update(frame(FLEW.ride, FLEW.ride.time + 1.55, false, FLEW.crash));
    expect(sprites[CUES + 1]?.visible).toBe(false);
  });

  it('says "Meta!" in yellow when the finish was too fast to land but still counts', () => {
    const { effects, sprites } = setup();
    expect(FELL_AT_FINISH.ride.outcome).toBe('finished');
    expect(FELL_AT_FINISH.ride.dismount?.result).toBe('fell');
    effects.update(frame(FELL_AT_FINISH.ride, FELL_AT_FINISH.ride.time + 0.3, false, FELL_AT_FINISH.crash));
    expect(sprites[CUES + 1]?.texture).toContain(`${STRINGS.finishCue}|54|gold`);
    expect(sprites[CUES + 1]?.visible).toBe(true);
  });

  it('bursts the impact word where the fallen rider first touches the ground, once the ragdoll is known', () => {
    const { effects, sprites } = setup();
    const { ride, crash } = FLEW;
    const hit = crash && impactOf(crash);
    if (!hit) throw new Error('expected an impact');
    effects.update(frame(ride, ride.time + hit.t + 0.1));
    expect(sprites[CUES + 2]?.visible).toBe(false);
    effects.update(frame(ride, ride.time + hit.t - 0.05, false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(false);
    effects.update(frame(ride, ride.time + hit.t + 0.1, false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(true);
    expect(sprites[CUES + 2]?.texture).toContain(`${STRINGS.impactCue}|34|burst`);
    effects.update(frame(ride, ride.time + hit.t + 0.6, false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(false);
  });

  it('bursts the impact word again inside the slow-motion replay, shorter, and not once the replay is over', () => {
    const { effects, sprites } = setup();
    const { ride, crash } = FLEW;
    const hit = crash && impactOf(crash);
    if (!crash || !hit) throw new Error('expected an impact');
    const slowFrom = crash.crashEnd - SLOWMO_WINDOW;
    const at = (ragdollT: number): number => ride.time + crash.crashEnd + (ragdollT - slowFrom) / SLOWMO_SPEED;
    effects.update(frame(ride, at(hit.t - 0.02), false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(false);
    effects.update(frame(ride, at(hit.t + 0.1), false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(true);
    effects.update(frame(ride, at(hit.t + 0.28), false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(true);
    effects.update(frame(ride, at(hit.t + 0.32), false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(false);
    effects.update(frame(ride, ride.time + crash.crashEnd + SLOWMO_WINDOW / SLOWMO_SPEED + 1, false, crash));
    expect(sprites[CUES + 2]?.visible).toBe(false);
  });

  it('bakes all the fall words with the ride, so nothing is painted when the rider falls', () => {
    const { effects } = setup();
    effects.update(frame(FLEW.ride, 0));
    const count = baked.keys.length;
    expect(baked.keys.some((key) => key.includes(`${STRINGS.fellCue}|54|white`))).toBe(true);
    expect(baked.keys.some((key) => key.includes(`${STRINGS.impactCue}|34|burst`))).toBe(true);
    effects.update(frame(FLEW.ride, FLEW.ride.time + 0.3, false, FLEW.crash));
    effects.update(frame(FLEW.ride, FLEW.ride.time + 0.9, false, FLEW.crash));
    expect(baked.keys).toHaveLength(count);
  });

  it('shows no fall words on a ride that stays on its feet or stalls', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 0.2));
    expect(baked.keys.some((key) => key.includes('|burst'))).toBe(false);
    expect(sprites[CUES + 2]?.visible).toBe(false);
  });

  it('shows neither confetti, landing cue nor final dust when the rider did not land', () => {
    if (!crashed || crashed.dismount?.result === 'landed') throw new Error('expected a ride without a landing');
    const { effects, sprites } = setup();
    effects.update(frame(crashed, crashed.time + 0.3));
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(0);
    expect(sprites[CUES + 1]?.texture).not.toContain(STRINGS.dismountCue(50));
    expect(visible(sprites, DUST.from, DUST.count)).toBe(0);
  });

  it('does no new work per frame: no new sprites and no new textures', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, 0));
    const sprite = sprites.length;
    const textures = baked.keys.length;
    for (let t = 0; t < hopped.time + 3; t += 1 / 60) effects.update(frame(hopped, t));
    expect(sprites).toHaveLength(sprite);
    expect(baked.keys).toHaveLength(textures);
  });

  it('draws no trail dot after the last landing', () => {
    const { effects, sprites } = setup();
    const last = hopped.hops.at(-1);
    if (!last) throw new Error('expected a hop');
    effects.update(frame(hopped, last.landingT + 0.2));
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBe(0);
  });

  it('keeps the confetti in place when only the view changes', () => {
    const { effects, sprites } = setup();
    effects.update(frame(landed, landed.time + 2.2));
    effects.update({ ...frame(landed, landed.time + 2.2), view: { ...view } });
    expect(visible(sprites, CONFETTI.from, CONFETTI.count)).toBe(0);
  });

  it.each<[Locale, string]>([
    ['pl', 'Na nogi! +50'],
    ['en', 'On your feet! +50'],
  ])('bakes the %s texts', (locale, finish) => {
    setLocale(locale);
    const { effects } = setup();
    effects.update(frame(hopped, 0));
    effects.update(frame(landed, 0));
    expect(getLocale()).toBe(locale);
    expect(baked.keys.some((key) => key.includes(`Hop! +${String(hopBonusShown)}|`))).toBe(true);
    expect(baked.keys.some((key) => key.includes(`${finish}|`))).toBe(true);
  });

  it('bakes the fall words in English', () => {
    setLocale('en');
    const { effects } = setup();
    effects.update(frame(FLEW.ride, 0));
    effects.update(frame(FELL_AT_FINISH.ride, 0));
    expect(baked.keys.some((key) => key.includes('Wipeout!|'))).toBe(true);
    expect(baked.keys.some((key) => key.includes('Finish!|'))).toBe(true);
    expect(baked.keys.some((key) => key.includes('BAM!|'))).toBe(true);
  });

  it('bakes the texts of the next ride before it plays', () => {
    const { effects } = setup();
    effects.update(frame(landed, 0));
    expect(baked.keys.some((key) => key.includes('Hop! +'))).toBe(false);
    effects.update(frame(hopped, 0));
    expect(baked.keys.some((key) => key.includes(`Hop! +${String(hopBonusShown)}|`))).toBe(true);
  });
});
