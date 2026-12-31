import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_TRACK,
  impactOf,
  rideDraft,
  replayWindow,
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
  type Bounds,
  CONFETTI_COUNT,
  hopCueBonus,
  hopCueGold,
  hopCueSize,
  hopPath,
  PUFF_CIRCLES,
  SPEED_LINE_COUNT,
  SPEED_LINES_MIN_SPEED,
  streakAt,
  CUE_MIN_SHARE,
  popScale,
} from './utils/rideEffects';

vi.mock('phaser', () => ({}));
const baked = vi.hoisted(() => ({
  keys: [] as string[],
  sizes: new Map<string, { width: number; height: number }>(),
  textWidth: 120,
}));
vi.mock('./canvasTexture', () => ({
  sceneKey: (_scene: unknown, name: string): string => `ride:${name}`,
  addCanvasTexture: (_scene: unknown, key: string, size: { width: number; height: number }): void => {
    baked.keys.push(key);
    baked.sizes.set(key, size);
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
  scaleY = 1;
  rotation = 0;
  setScale(scale: number, scaleY = scale): this {
    this.scale = scale;
    this.scaleY = scaleY;
    return this;
  }
  setDepth(): this {
    return this;
  }
  setAngle(angle: number): this {
    this.angle = angle;
    return this;
  }
  setRotation(rotation: number): this {
    this.rotation = rotation;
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
const STREAKS = { from: CUES + 3, count: SPEED_LINE_COUNT };

beforeEach(() => {
  baked.keys.length = 0;
  baked.textWidth = 120;
  vi.stubGlobal('document', {
    createElement: (): object => ({
      getContext: (): object => ({ measureText: (): object => ({ width: baked.textWidth }), font: '' }),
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

  it('shows no streaks or trail once the clock is at the end of a ride that had both', () => {
    const { effects, sprites } = setup();
    const streaking = hopped.samples.some((sample) => {
      effects.update(frame(hopped, sample.t));
      return visible(sprites, STREAKS.from, STREAKS.count) > 0;
    });
    expect(streaking).toBe(true);
    effects.update(frame(hopped, hop.takeoffT + 0.1));
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBeGreaterThan(0);
    effects.update(frame(hopped, hopped.time));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
    expect(visible(sprites, TRAIL.from, TRAIL.count)).toBe(0);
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

  /** The box the tilted, popping word really covers. */
  const covered = (cue: Sprite | undefined): { left: number; top: number; right: number; bottom: number } => {
    const size = baked.sizes.get(cue?.texture ?? '');
    if (!cue?.visible || !size) throw new Error('expected a word on screen');
    const radians = (Math.abs(cue.angle) * Math.PI) / 180;
    const width = size.width * cue.scale;
    const height = size.height * cue.scale;
    const halfWidth = (width * Math.cos(radians) + height * Math.sin(radians)) / 2;
    const halfHeight = (height * Math.cos(radians) + width * Math.sin(radians)) / 2;
    return { left: cue.x - halfWidth, top: cue.y - halfHeight, right: cue.x + halfWidth, bottom: cue.y + halfHeight };
  };

  it.each([
    ['a short word', 120, 480],
    ['a word wider than the screen', 700, 480],
  ])('keeps every corner of %s, tilted and popping, inside the area', (_name, textWidth, areaWidth) => {
    baked.textWidth = textWidth;
    const bounds = { left: 44, top: 60, right: 44 + areaWidth, bottom: 300 };
    const { effects, sprites } = setup();
    const corners = [
      [0, 0],
      [900, 0],
      [0, 900],
      [900, 900],
    ] as const;
    for (const age of [0, 0.05, 0.1, 0.2, 0.4]) {
      for (const [x, y] of corners) {
        effects.update({ ...frame(hopped, hop.landingT + age), bounds, view: { ...view, toScreen: () => ({ x, y }) } });
        const box = covered(sprites[CUES]);
        expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
        expect(box.right).toBeLessThanOrEqual(bounds.right + 1e-6);
        expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1e-6);
        expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1e-6);
      }
    }
  });

  it.each([
    ['a fall off the slide', FLEW],
    ['a fall past the finish', FELL_AT_FINISH],
  ])('keeps the closing word and the impact word of %s inside the area', (_name, run) => {
    baked.textWidth = 700;
    const { ride, crash } = run;
    if (!crash) throw new Error('expected a fall');
    const bounds = { left: 44, top: 60, right: 524, bottom: 300 };
    const { effects, sprites } = setup();
    const seen = new Set<number>();
    for (const [x, y] of [
      [0, 0],
      [900, 900],
    ] as const) {
      for (let since = 0; since <= crash.crashEnd; since += 0.02) {
        const at = { ...view, toScreen: (): { x: number; y: number } => ({ x, y }) };
        effects.update({ ...frame(ride, ride.time + since, false, crash), bounds, view: at });
        for (const slot of [CUES + 1, CUES + 2]) {
          if (!sprites[slot]?.visible) continue;
          seen.add(slot);
          const box = covered(sprites[slot]);
          expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
          expect(box.right).toBeLessThanOrEqual(bounds.right + 1e-6);
          expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1e-6);
          expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1e-6);
        }
      }
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([CUES + 1, CUES + 2]);
  });

  describe('a word that would hide the rider', () => {
    const bounds = { left: 0, top: 60, right: 640, bottom: 360 };
    const face = (x: number, top = 90): Bounds => ({ left: x - 20, top, right: x + 20, bottom: top + 40 });
    // a tiny scale puts every point of the track at the same spot of the screen
    const still = { scale: 1e-6, toScreen: (): { x: number; y: number } => ({ x: 320, y: 150 }) };
    const shown = (run: { ride: RideResult; crash?: Ragdoll }, clock: number, head: Bounds): EffectsFrame => ({
      ...frame(run.ride, clock, false, run.crash),
      view: still,
      bounds,
      face: head,
    });
    const WORDS = [
      ['the hop word', { ride: hopped }, hop.landingT, 0.9, CUES],
      ['the landing word', { ride: landed }, landed.time, 2.4, CUES + 1],
      ['the finish word', { ride: FELL_AT_FINISH.ride }, FELL_AT_FINISH.ride.time, 1.5, CUES + 1],
      ['the fall word', { ride: FLEW.ride }, FLEW.ride.time, 1.5, CUES + 1],
    ] as const;

    it.each(WORDS)('puts %s beside the head, below the top and on screen', (_name, run, born, life, slot) => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const head = face(300);
      for (let age = 0.01; age < life; age += 0.05) {
        effects.update(shown(run, born + age, head));
        const box = covered(sprites[slot]);
        expect(box.left >= head.right || box.right <= head.left).toBe(true);
        expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
        expect(box.right).toBeLessThanOrEqual(bounds.right + 1e-6);
        expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1e-6);
      }
    });

    it('stays on the side it took while the head crosses the screen', () => {
      const { effects, sprites } = setup();
      for (let i = 0; i <= 10; i++) {
        const head = face(250 + i * 14);
        effects.update(shown({ ride: landed }, landed.time + 0.05 + i * 0.1, head));
        expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(head.right);
      }
    });

    const anchored = (y: number): EffectsFrame['view'] => ({
      scale: 1e-6,
      toScreen: (): { x: number; y: number } => ({ x: 320, y }),
    });

    it('moves beside once when the rider carries a word shown above to the top, and stays there', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const at = (age: number, y: number, head: Bounds): void => {
        effects.update({ ...shown({ ride: landed }, landed.time + age, head), view: anchored(y) });
      };
      at(0.3, 300, face(320, 300));
      expect(sprites[CUES + 1]?.x).toBeCloseTo(320);
      at(0.4, 150, face(320));
      at(0.6, 150, face(320));
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(340);
      at(0.7, 300, face(320, 300));
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(340);
    });

    it('does not move a word the head merely rises into, away from the top', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const at = (age: number, head: Bounds): void => {
        effects.update({ ...shown({ ride: landed }, landed.time + age, head), view: anchored(320) });
      };
      at(0.3, face(320, 320));
      at(0.4, face(320, 200));
      expect(sprites[CUES + 1]?.x).toBeCloseTo(320);
    });

    it.each([
      ['the closing word first', 0],
      ['the burst already up', 0.4],
    ])('keeps the closing word and the burst on different sides of the head, %s', (_name, late) => {
      baked.textWidth = 360;
      const { ride, crash } = FLEW;
      if (!crash) throw new Error('expected a fall');
      const { effects, sprites } = setup();
      const head = face(300);
      const both = new Set<number>();
      for (let since = late; since <= crash.crashEnd; since += 0.02) {
        effects.update(shown({ ride, crash }, ride.time + since, head));
        const [word, burst] = [sprites[CUES + 1], sprites[CUES + 2]];
        if (!word?.visible || !burst?.visible) continue;
        both.add(since);
        const [a, b] = [covered(word), covered(burst)];
        expect(a.right <= b.left + 1e-6 || b.right <= a.left + 1e-6).toBe(true);
      }
      expect(both.size).toBeGreaterThan(0);
    });

    it('moves the closing word to the other side than the burst already beside the head', () => {
      baked.textWidth = 360;
      const { ride, crash } = FLEW;
      const impact = crash && impactOf(crash);
      if (!crash || !impact) throw new Error('expected an impact');
      const { effects, sprites } = setup();
      const at = (since: number, y: number, head: Bounds): void => {
        effects.update({ ...shown({ ride, crash }, ride.time + since, head), view: anchored(y) });
      };
      // low enough for the closing word to stay above the head, too high for the taller burst
      at(0.01, 243, face(320, 235));
      at(impact.t + 0.1, 243, face(320, 235));
      expect(sprites[CUES + 1]?.x).toBeCloseTo(320);
      expect(covered(sprites[CUES + 2]).left).toBeGreaterThanOrEqual(340);
      at(impact.t + 0.11, 150, face(320));
      at(impact.t + 0.3, 150, face(320));
      expect(covered(sprites[CUES + 1]).right).toBeLessThanOrEqual(300);
    });

    it.each([
      [false, 40],
      [true, Infinity],
    ])('glides to its place beside the head unless motion is reduced (%s)', (reducedMotion, step) => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const at = (age: number, y: number, head: Bounds): void => {
        effects.update({ ...shown({ ride: landed }, landed.time + age, head), view: anchored(y), reducedMotion });
      };
      at(0.3, 300, face(320, 300));
      let last = sprites[CUES + 1]?.x ?? 0;
      let largest = 0;
      for (let age = 0.316; age < 0.7; age += 0.016) {
        at(age, 150, face(320));
        const x = sprites[CUES + 1]?.x ?? 0;
        largest = Math.max(largest, Math.abs(x - last));
        last = x;
      }
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(340);
      if (reducedMotion) expect(largest).toBeGreaterThan(100);
      else expect(largest).toBeLessThanOrEqual(step);
    });

    it('never grows again while the rider moves about, however the room beside changes', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const sizes = [300, 250, 340, 250, 300].map((x, i) => {
        effects.update(shown({ ride: landed }, landed.time + 0.5 + i * 0.1, face(x)));
        return sprites[CUES + 1]?.scale ?? 0;
      });
      for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1] ?? 0);
      expect(sizes.at(-1)).toBeLessThan(sizes[0] ?? 0);
    });

    it('chooses again for a word shown anew', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      effects.update(shown({ ride: landed }, landed.time + 0.5, face(250)));
      expect(sprites[CUES + 1]?.x).toBeGreaterThan(250);
      effects.update(undefined);
      effects.update(shown({ ride: landed }, landed.time + 0.5, face(400)));
      expect(sprites[CUES + 1]?.x).toBeLessThan(400);
    });

    it('chooses again for the next hop while the word of the last one is still up', () => {
      baked.textWidth = 360;
      const next = { ...hop, takeoffT: hop.takeoffT + 0.4, landingT: hop.landingT + 0.4 };
      const twice = { ...hopped, hops: [hop, next] };
      const { effects, sprites } = setup();
      effects.update(shown({ ride: twice }, hop.landingT + 0.1, face(250)));
      expect(sprites[CUES]?.x).toBeGreaterThan(250);
      effects.update(shown({ ride: twice }, next.landingT + 0.05, face(400)));
      expect(sprites[CUES]?.x).toBeLessThan(400);
    });

    it('chooses again, and may grow back, when the screen changes under a word', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const before = shown({ ride: landed }, landed.time + 0.5, face(400));
      effects.update(before);
      const small = sprites[CUES + 1]?.scale ?? 0;
      effects.update({ ...before, bounds: { ...bounds, right: 900 } });
      expect(sprites[CUES + 1]?.x).toBeGreaterThan(400);
      expect(sprites[CUES + 1]?.scale).toBeGreaterThan(small);
    });

    it('chooses again for the word of another ride', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      effects.update(shown({ ride: landed }, landed.time + 0.5, face(250)));
      effects.update(shown({ ride: { ...landed } }, landed.time + 0.5, face(400)));
      expect(sprites[CUES + 1]?.x).toBeLessThan(400);
    });

    it('shows a word replayed from before its glide where it glided to', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const at = (age: number, y: number, head: Bounds): void => {
        effects.update({ ...shown({ ride: landed }, landed.time + age, head), view: anchored(y) });
      };
      at(0.3, 300, face(320, 300));
      at(0.4, 150, face(320));
      at(0.35, 150, face(320));
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(340);
    });

    it('starts beside the head when only the popped word would not fit above it', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      // room for the word at rest between the top and the head, not for the word at the top of its pop
      effects.update({ ...shown({ ride: landed }, landed.time + 0.01, face(320, 222)), view: anchored(230) });
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(340);
    });

    /** The share of its size a word is drawn at, the pop aside. */
    const share = (cue: Sprite | undefined, age: number): number => (cue?.scale ?? 0) / popScale(age);

    it.each(WORDS)('keeps %s readable and on screen, wherever the head goes', (_name, run, born, life, slot) => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      for (let age = 0.01, x = 100; age < life; age += 0.05, x = x < 620 ? x + 40 : 100) {
        effects.update(shown(run, born + age, face(x)));
        expect(share(sprites[slot], age)).toBeGreaterThanOrEqual(CUE_MIN_SHARE);
        expect(covered(sprites[slot]).right).toBeLessThanOrEqual(bounds.right + 1e-6);
        expect(covered(sprites[slot]).left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
      }
    });

    it('chooses again for a replayed word whose side has no room any more', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      effects.update(shown({ ride: landed }, landed.time + 1, face(250)));
      effects.update(shown({ ride: landed }, landed.time + 0.5, face(620)));
      expect(share(sprites[CUES + 1], 0.5)).toBeGreaterThanOrEqual(CUE_MIN_SHARE);
      // past the glide to the new place
      effects.update(shown({ ride: landed }, landed.time + 0.7, face(620)));
      expect(share(sprites[CUES + 1], 0.7)).toBeGreaterThanOrEqual(CUE_MIN_SHARE);
      expect(covered(sprites[CUES + 1]).right).toBeLessThanOrEqual(600);
    });

    it('judges the room for a word at no less than its size at rest, while it pops in', () => {
      baked.textWidth = 1100;
      const { effects, sprites } = setup();
      effects.update(shown({ ride: landed }, landed.time + 0.001, face(560)));
      effects.update(shown({ ride: landed }, landed.time + 0.01, face(300)));
      // past the glide, which one more change of mind would have started over
      effects.update(shown({ ride: landed }, landed.time + 0.2, face(300)));
      expect(sprites[CUES + 1]?.x).toBeCloseTo(320);
    });

    it('stands beside the head from its first frame when only its popped size is too big for that', () => {
      baked.textWidth = 920;
      const { effects, sprites } = setup();
      const head = face(300);
      effects.update(shown({ ride: landed }, landed.time + 0.001, head));
      expect(covered(sprites[CUES + 1]).left).toBeGreaterThanOrEqual(head.right);
    });

    it.each([
      ['left', 250, -100],
      ['right', 400, 740],
    ])('stays on screen beside a head that is off it to the %s', (_name, first, later) => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      effects.update(shown({ ride: landed }, landed.time + 1, face(first)));
      effects.update(shown({ ride: landed }, landed.time + 0.5, face(later)));
      const box = covered(sprites[CUES + 1]);
      expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
      expect(box.right).toBeLessThanOrEqual(bounds.right + 1e-6);
    });

    it('stays inside the area in every frame of a glide, while the word still pops', () => {
      baked.textWidth = 360;
      const { effects, sprites } = setup();
      const at = (age: number, y: number, head: Bounds): void => {
        const view = { scale: 1e-6, toScreen: (): { x: number; y: number } => ({ x: 640, y }) };
        effects.update({ ...shown({ ride: landed }, landed.time + age, head), view });
      };
      at(0.001, 300, face(620, 300));
      for (let age = 0.017; age < 0.4; age += 0.016) {
        at(age, 150, face(620));
        const box = covered(sprites[CUES + 1]);
        expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-6);
        expect(box.right).toBeLessThanOrEqual(bounds.right + 1e-6);
        expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1e-6);
        expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1e-6);
      }
    });

    it('leaves a word where it was when it fits above the head', () => {
      const at = (head?: Bounds): [number | undefined, number | undefined, number | undefined] => {
        const { effects, sprites } = setup();
        const low = { scale: 1e-6, toScreen: (): { x: number; y: number } => ({ x: 320, y: 300 }) };
        effects.update({ ...frame(landed, landed.time + 0.5), view: low, face: head });
        const cue = sprites[CUES + 1];
        return [cue?.x, cue?.y, cue?.scale];
      };
      expect(at(face(320, 290))).toEqual(at());
    });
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
    const slowFrom = replayWindow(crash).from;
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

  it('takes the hop word away when the fall word comes, and never shows both', () => {
    const { effects, sprites } = setup();
    const { ride } = FLEW;
    const hops = hopped.hops.map((h) => (h === hop ? { ...h, landingT: ride.time - 0.2 } : { ...h, landingT: -10 }));
    const late = { ...ride, hops };
    let both = 0;
    effects.update(frame(late, ride.time - 0.1, false, FLEW.crash));
    expect(sprites[CUES]?.visible).toBe(true);
    expect(sprites[CUES + 1]?.visible).toBe(false);
    for (let clock = ride.time - 0.3; clock < ride.time + 2; clock += 0.02) {
      effects.update(frame(late, clock, false, FLEW.crash));
      if (sprites[CUES]?.visible && sprites[CUES + 1]?.visible) both++;
    }
    expect(both).toBe(0);
    effects.update(frame(late, ride.time + 0.1, false, FLEW.crash));
    expect(sprites[CUES + 1]?.texture).toContain(STRINGS.fellCue);
    expect(sprites[CUES]?.visible).toBe(false);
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

describe('speed streaks', () => {
  const airborneAt = (t: number): boolean => hopped.hops.some((h) => t >= h.takeoffT && t < h.landingT);
  const fast = hopped.samples.find((sample) => sample.speed > SPEED_LINES_MIN_SPEED + 1 && !airborneAt(sample.t));
  if (!fast) throw new Error('expected a fast ride on the ground');

  it('shows four streaks while riding fast on the ground, from one pooled texture', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, fast.t));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
    expect(new Set(sprites.slice(STREAKS.from, STREAKS.from + 4).map((s) => s.texture)).size).toBe(1);
  });

  it('shows no streaks at or below the speed where the gauge turns orange', () => {
    const slow = hopped.samples.find((s) => s.speed <= SPEED_LINES_MIN_SPEED && s.t < hopped.time);
    if (!slow) throw new Error('expected a slow sample');
    const { effects, sprites } = setup();
    effects.update(frame(hopped, slow.t));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  it('shows no streaks in the air', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, hop.takeoffT + 0.05));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  it('shows no streaks under reduced motion', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, fast.t, true));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  it('hides the streaks when the ride is over and when the ride is left', () => {
    const { effects, sprites } = setup();
    effects.update(frame(hopped, fast.t));
    effects.update(frame(hopped, hopped.time + 0.1));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
    effects.update(frame(hopped, fast.t));
    effects.update(undefined);
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  it('shows no streaks during the slow-motion replay of a fall', () => {
    const { effects, sprites } = setup();
    effects.update(frame(FLEW.ride, FLEW.ride.time + 0.2, false, FLEW.crash));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  const synthetic = (
    speed: (t: number) => number,
    hops: RideResult['hops'] = [],
    time = 3,
    heading = 0,
  ): RideResult => ({
    ...landed,
    time,
    hops,
    dismount: undefined,
    samples: Array.from({ length: 31 }, (_, k) => ({ t: k / 10, x: k / 10, y: 0, speed: speed(k / 10), heading })),
  });

  it('draws longer streaks at higher speed, and the same length from full speed up', () => {
    const lengthAt = (speed: number): number => {
      const { effects, sprites } = setup();
      effects.update(
        frame(
          synthetic(() => speed),
          1,
        ),
      );
      return (sprites[STREAKS.from]?.scale ?? 0) * 32;
    };
    const slower = lengthAt(SPEED_LINES_MIN_SPEED + 1);
    const faster = lengthAt(SPEED_LINES_MIN_SPEED + 3);
    expect(slower).toBeCloseTo(18 + 22 * 0.25, 9);
    expect(faster).toBeCloseTo(18 + 22 * 0.75, 9);
    expect(lengthAt(SPEED_LINES_MIN_SPEED + 4)).toBeCloseTo(40, 9);
    expect(lengthAt(SPEED_LINES_MIN_SPEED + 9)).toBeCloseTo(40, 9);
  });

  it('places each streak with the pure geometry around the rider and keeps their thickness', () => {
    const ride = synthetic(() => SPEED_LINES_MIN_SPEED + 2, [], 3, 0.5);
    const { effects, sprites } = setup();
    effects.update(frame(ride, 1));
    const rider = view.toScreen({ x: 1, y: 0 });
    const expected = { x: 0, y: 0, length: 0, angle: 0 };
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      streakAt(i, 1, SPEED_LINES_MIN_SPEED + 2, 0.5, expected);
      const sprite = sprites[STREAKS.from + i];
      expect(sprite?.x).toBeCloseTo(rider.x + expected.x, 9);
      expect(sprite?.y).toBeCloseTo(rider.y + expected.y, 9);
      expect(sprite?.rotation).toBeCloseTo(expected.angle, 9);
      expect(sprite?.scaleY).toBe(1);
    }
  });

  it('shows streaks again after landing a hop, but not while airborne, even when fast', () => {
    const ride = synthetic(() => SPEED_LINES_MIN_SPEED + 2, [{ takeoffT: 1, landingT: 2, airtime: 1 }]);
    const { effects, sprites } = setup();
    effects.update(frame(ride, 0.5));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
    effects.update(frame(ride, 1.5));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
    effects.update(frame(ride, 2.5));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
  });

  it('follows the speed of the ride: streaks only where it is faster than the threshold', () => {
    const ride = synthetic((t) => (t < 1 ? SPEED_LINES_MIN_SPEED - 1 : SPEED_LINES_MIN_SPEED + 1));
    const { effects, sprites } = setup();
    effects.update(frame(ride, 0.5));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
    effects.update(frame(ride, 1.5));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
  });

  it('shows streaks only from the start of the ride up to its end', () => {
    const ride = synthetic(() => SPEED_LINES_MIN_SPEED + 2);
    const { effects, sprites } = setup();
    effects.update(frame(ride, -0.1));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
    effects.update(frame(ride, 0));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
    effects.update(frame(ride, ride.time - 0.01));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(4);
    effects.update(frame(ride, ride.time));
    expect(visible(sprites, STREAKS.from, STREAKS.count)).toBe(0);
  });

  it('creates the four streaks once and never again while the frames go by', () => {
    const ride = synthetic(() => SPEED_LINES_MIN_SPEED + 2);
    const { effects, sprites } = setup();
    effects.update(frame(ride, 0.5));
    const count = sprites.length;
    for (let k = 0; k < 20; k++) effects.update(frame(ride, 0.5 + k * 0.05));
    expect(sprites).toHaveLength(count);
    expect(sprites.slice(STREAKS.from, STREAKS.from + 4)).toHaveLength(4);
    expect(sprites.slice(STREAKS.from, STREAKS.from + 4).every((s) => s.texture.endsWith('streak'))).toBe(true);
  });
});
