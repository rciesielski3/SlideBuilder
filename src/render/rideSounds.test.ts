import { describe, expect, it } from 'vitest';
import { WORLDS } from '../content/worlds';
import { freshProgress, type DraftRun, type Reward, type WorldDef } from '../core';
import { RideSounds } from './rideSounds';
import { RECORDED, recordedRun } from './recordedRides';
import { speedLevel } from './utils/rideCues';
import { sampleAt } from './utils/rideEffects';
import { REWARD_LOCK, reduceGame, startLevel, type GameState, type ResultWindow } from './utils/game';
import { SCORE_DWELL } from './utils/flow';

const cap: Reward = { kind: 'skin', id: 'cap', when: 'complete' };
const world = (id: string): WorldDef => {
  const found = WORLDS.find((w) => w.id === id);
  if (!found) throw new Error(`no world ${id}`);
  return found;
};

const base = (): GameState => {
  const game = startLevel(WORLDS, { worldId: 'w1', levelIndex: 3 }, freshProgress());
  if (!game) throw new Error('no level');
  return game;
};

const playing = (run: DraftRun, elapsed: number): GameState => {
  const game = base();
  return { ...game, flow: { screen: 'playing', session: game.flow.session, draft: game.flow.draft, run, elapsed } };
};

const scored = (run: DraftRun, dwell = 0, extra: Partial<GameState> = {}): GameState => {
  const game = reduceGame(playing(run, 0), { type: 'tap' }, WORLDS);
  if (game.flow.screen !== 'score') throw new Error('expected the result');
  return { ...game, flow: { ...game.flow, shown: dwell }, windows: [], shown: 0, ...extra };
};

const rig = (): {
  sounds: RideSounds;
  log: string[];
  speeds: number[];
  count: (what: string) => number;
} => {
  const log: string[] = [];
  const speeds: number[] = [];
  const sounds = new RideSounds(
    (event): void => {
      log.push(event);
    },
    {
      startRide: (): void => {
        log.push('loop:start');
      },
      setRideSpeed: (level): void => {
        speeds.push(level);
      },
      stopRide: (): void => {
        log.push('loop:stop');
      },
    },
  );
  return { sounds, log, speeds, count: (what) => log.filter((entry) => entry === what).length };
};

const ride = (name: keyof typeof RECORDED): DraftRun => recordedRun(name);

const stepsTo = (sounds: RideSounds, run: DraftRun, to: number, dt = 1 / 60): number => {
  let at = 0;
  while (at < to) {
    at = Math.min(to, at + dt);
    sounds.update(playing(run, at));
  }
  return at;
};

describe('RideSounds cues', () => {
  it('plays takeoff, hopland and feet once each in order, stopping the loop before the feet', () => {
    const { sounds, log } = rig();
    const run = ride('hopAndFeet');
    stepsTo(sounds, run, run.ride.time + 0.6);
    expect(log).toEqual(['loop:start', 'takeoff', 'hopland', 'loop:stop', 'feet', 'star1', 'star2', 'star3']);
  });

  it('plays the stars of a landing with the lighting of the goal pills, one every quarter second from the finish', () => {
    const { sounds, log } = rig();
    const run = ride('hopAndFeet');
    stepsTo(sounds, run, run.ride.time + 0.01);
    expect(log.filter((e) => e.startsWith('star'))).toEqual(['star1']);
    stepsTo(sounds, run, run.ride.time + 0.3);
    expect(log.filter((e) => e.startsWith('star'))).toEqual(['star1', 'star2']);
  });

  it('plays every cue once, in order, when a frame skips the whole ride', () => {
    const { sounds, log } = rig();
    const run = ride('twoHopsAndFeet');
    sounds.update(playing(run, run.ride.time + 5));
    sounds.update(playing(run, run.ride.time + 5.1));
    expect(log.filter((e) => !e.startsWith('star'))).toEqual(['takeoff', 'hopland', 'takeoff', 'hopland', 'feet']);
    expect(log.filter((e) => e.startsWith('star'))).toHaveLength(3);
  });

  it('plays the cues of a skipped frame between two ticks without losing a hop', () => {
    const { sounds, log } = rig();
    const run = ride('twoHopsAndFeet');
    const [first] = run.ride.hops;
    sounds.update(playing(run, (first?.takeoffT ?? 0) - 0.01));
    sounds.update(playing(run, run.ride.time - 0.01));
    expect(log).toEqual(['loop:start', 'takeoff', 'hopland', 'takeoff', 'hopland']);
  });

  it('is silent for a ride that stalls: no cue, no stars, loop stopped', () => {
    const { sounds, log } = rig();
    const run = ride('stalled');
    stepsTo(sounds, run, run.ride.time + 0.1);
    sounds.update(scored(run, 0.6));
    expect(log).toEqual(['loop:start', 'loop:stop']);
  });
});

describe('RideSounds loop speed', () => {
  it('sets the speed of the sample under the speedometer on every frame while on the track', () => {
    const { sounds, speeds } = rig();
    const run = ride('hopAndFeet');
    const times = [0.1, 0.5, 1, run.ride.time - 0.01];
    for (const at of times) sounds.update(playing(run, at));
    expect(speeds).toEqual(times.map((at) => speedLevel(sampleAt(run.ride.samples, at) ?? { speed: 0 })));
    expect(new Set(speeds).size).toBeGreaterThan(1);
    for (const level of speeds) expect(level).toBeGreaterThanOrEqual(0);
    for (const level of speeds) expect(level).toBeLessThanOrEqual(1);
  });

  it('sets no speed once the rider is off the track', () => {
    const { sounds, speeds } = rig();
    const run = ride('hopAndFeet');
    sounds.update(playing(run, run.ride.time - 0.01));
    const before = speeds.length;
    sounds.update(playing(run, run.ride.time + 0.5));
    sounds.update(scored(run, 0));
    expect(speeds).toHaveLength(before);
  });

  it('restarts the loop for a new ride that replaces the running one without a build screen between', () => {
    const { sounds, log } = rig();
    const first = ride('hopAndFeet');
    sounds.update(playing(first, 0.2));
    sounds.update(playing(ride('hopAndFeet'), 0.2));
    expect(log).toEqual(['loop:start', 'loop:stop', 'loop:start']);
  });
});

describe('RideSounds fall', () => {
  it('waits for the ragdoll, plays the fall at the first touch of the ground and stays silent through the replay', () => {
    const { sounds, log, count } = rig();
    const run = ride('fellWithHopAndStars');
    const { crash } = run;
    if (!crash) throw new Error('expected a ragdoll');
    const pending = { ...run, crash: undefined };
    stepsTo(sounds, pending, run.ride.time);
    expect(log).toEqual(['loop:start', 'takeoff', 'hopland', 'loop:stop']);
    sounds.update(playing(run, run.ride.time));
    expect(count('fall')).toBe(0);
    sounds.update(playing(run, run.ride.time + crash.crashEnd + 0.5));
    expect(count('fall')).toBe(1);
    for (let at = 0; at < 3; at += 0.1) sounds.update(playing(run, run.ride.time + crash.crashEnd + at));
    expect(log.filter((e) => e !== 'star1')).toEqual(['loop:start', 'takeoff', 'hopland', 'loop:stop', 'fall']);
    expect(count('loop:start')).toBe(1);
    expect(count('loop:stop')).toBe(1);
  });

  it('holds the stars of a fall that earned some until the result, after the fall', () => {
    const { sounds, log } = rig();
    const run = ride('fellWithHopAndStars');
    sounds.update(playing(run, run.ride.time + 9));
    expect(log.filter((e) => e.startsWith('star'))).toEqual([]);
    sounds.update(scored(run, 0));
    sounds.update(scored(run, 0.3));
    sounds.update(scored(run, 0.6));
    expect(log.slice(-4)).toEqual(['fall', 'star1', 'star2', 'star3']);
    expect(log.filter((e) => e === 'fall')).toHaveLength(1);
  });

  it('plays no star for a crash with no stars', () => {
    const { sounds, log } = rig();
    const run = ride('flewOff');
    sounds.update(playing(run, run.ride.time + 9));
    sounds.update(scored(run, 0.6));
    expect(log.filter((e) => e.startsWith('star'))).toEqual([]);
    expect(log).toContain('fall');
  });

  it('plays the fall when the ragdoll never comes and the result shows', () => {
    const { sounds, log } = rig();
    const run = { ...ride('flewOff'), crash: undefined };
    stepsTo(sounds, run, run.ride.time);
    sounds.update(scored(run, 0.1));
    expect(log.filter((e) => e === 'fall')).toHaveLength(1);
  });
});

describe('RideSounds skip', () => {
  it('lights the stars of a skipped ride at the rhythm of the result, not all at once', () => {
    const { sounds, log } = rig();
    const run = ride('hopAndFeet');
    sounds.update(playing(run, 0.2));
    sounds.update(scored(run, 0), true);
    expect(log.filter((e) => e.startsWith('star'))).toEqual(['star1']);
    sounds.update(scored(run, 0.3));
    expect(log.filter((e) => e.startsWith('star'))).toEqual(['star1', 'star2']);
  });

  it('drops the hops it never reached, plays the outcome once and the stars one after another', () => {
    const { sounds, log } = rig();
    const run = ride('hopAndFeet');
    stepsTo(sounds, run, 0.2);
    sounds.update(scored(run, 0), true);
    sounds.update(scored(run, 0.3));
    sounds.update(scored(run, 0.6));
    sounds.update(scored(run, 0.6));
    expect(log).toEqual(['loop:start', 'loop:stop', 'feet', 'star1', 'star2', 'star3']);
  });

  it('does not play a second fall when the skip comes in the replay or the ragdoll arrives later', () => {
    const replay = rig();
    const run = ride('fellOneStar');
    replay.sounds.update(playing(run, run.ride.time + (run.crash?.crashEnd ?? 0) + 0.5));
    replay.sounds.update(scored(run, 0, {}), true);
    expect(replay.count('fall')).toBe(1);

    const late = rig();
    const pending = { ...run, crash: undefined };
    late.sounds.update(playing(pending, 0.1));
    late.sounds.update(scored(pending, 0), true);
    late.sounds.update(scored(run, 0.1));
    late.sounds.update(scored(run, 0.2));
    expect(late.count('fall')).toBe(1);
  });
});

describe('RideSounds late ragdoll', () => {
  it('plays the fall once when the result already showed before the ragdoll came', () => {
    const { sounds, count } = rig();
    const run = ride('fellOneStar');
    const pending = { ...run, crash: undefined };
    sounds.update(playing(pending, run.ride.time));
    sounds.update(scored(pending, 0.1));
    sounds.update(scored(run, 0.2));
    sounds.update(scored(run, 0.3));
    expect(count('fall')).toBe(1);
  });
});

describe('RideSounds fall off the middle of the slide', () => {
  it('plays the fall when the rider hits the slide, before the ground and before the replay', () => {
    const { sounds, count } = rig();
    const run = ride('flewOffMidSlide');
    const crashEnd = run.crash?.crashEnd ?? 0;
    stepsTo(sounds, run, run.ride.time + 0.3);
    expect(count('fall')).toBe(0);
    stepsTo(sounds, run, run.ride.time + 0.8);
    expect(count('fall')).toBe(1);
    stepsTo(sounds, run, run.ride.time + crashEnd + 3);
    expect(count('fall')).toBe(1);
  });
});

describe('RideSounds loop exits', () => {
  const exits: [string, (sounds: RideSounds, run: DraftRun) => void][] = [
    [
      'skip',
      (sounds, run): void => {
        sounds.update(scored(run), true);
      },
    ],
    [
      'natural end',
      (sounds, run): void => {
        sounds.update(scored(run, 0));
      },
    ],
    [
      'back to the build screen',
      (sounds): void => {
        sounds.update(base());
      },
    ],
    [
      'scene shutdown or destroy',
      (sounds): void => {
        sounds.stop();
      },
    ],
  ];

  it.each(exits)('stops the loop on %s', (_name, leave) => {
    const { sounds, count } = rig();
    const run = ride('hopAndFeet');
    stepsTo(sounds, run, 0.5);
    expect(count('loop:start')).toBe(1);
    leave(sounds, run);
    expect(count('loop:stop')).toBe(1);
    leave(sounds, run);
    expect(count('loop:stop')).toBe(1);
  });

  it('starts a fresh ride with its own loop and cues after the first one was left', () => {
    const { sounds, log } = rig();
    const run = ride('twoHopsAndFeet');
    stepsTo(sounds, run, run.ride.time + 0.6);
    sounds.update(base());
    const again = ride('twoHopsAndFeet');
    stepsTo(sounds, again, again.ride.time + 0.6);
    expect(log.filter((e) => e === 'loop:start')).toHaveLength(2);
    expect(log.filter((e) => e === 'feet')).toHaveLength(2);
    expect(log.filter((e) => e === 'star3')).toHaveLength(2);
  });

  it('works without a sound port at all', () => {
    const sounds = new RideSounds(undefined, undefined);
    const run = ride('hopAndFeet');
    expect(() => {
      stepsTo(sounds, run, run.ride.time + 1);
      sounds.update(scored(run, 0.6));
      sounds.stop();
    }).not.toThrow();
  });
});

describe('RideSounds announcements of the result', () => {
  const run = ride('hopAndFeet');
  const rewardWindow = (): ResultWindow => ({ kind: 'reward', reward: cap });
  const worldWindow = (): ResultWindow => ({ kind: 'world', world: world('w1') });
  const showing = (windows: readonly ResultWindow[], shown = 0): GameState =>
    scored(run, SCORE_DWELL, { windows, shown });
  const announced = (log: readonly string[]): string[] => log.filter((e) => e === 'reward' || e === 'world');

  it('plays reward once when its window opens, however many ticks it stays open or becomes active', () => {
    const { sounds, count } = rig();
    const window = rewardWindow();
    sounds.update(scored(run, 0.3, { windows: [window] }));
    expect(count('reward')).toBe(0);
    for (const shown of [0, 0.1, 0.3, REWARD_LOCK, REWARD_LOCK]) sounds.update(showing([window], shown));
    expect(count('reward')).toBe(1);
  });

  it('plays world once for a window that stays on screen', () => {
    const { sounds, count } = rig();
    const window = worldWindow();
    for (let i = 0; i < 5; i += 1) sounds.update(showing([window]));
    expect(count('world')).toBe(1);
  });

  it('plays world again for a different window in a later result', () => {
    const { sounds, count } = rig();
    sounds.update(showing([worldWindow()]));
    sounds.update(showing([worldWindow()]));
    expect(count('world')).toBe(2);
  });

  it('plays reward and world each at their own opening, never together, and nothing again once answered', () => {
    const { sounds, log } = rig();
    const reward = rewardWindow();
    const opens = worldWindow();
    sounds.update(showing([reward, opens]));
    sounds.update(showing([reward, opens], REWARD_LOCK));
    expect(announced(log)).toEqual(['reward']);
    sounds.update(showing([opens]));
    sounds.update(showing([opens]));
    expect(announced(log)).toEqual(['reward', 'world']);
    sounds.update(showing([]));
    sounds.update(base());
    expect(announced(log)).toEqual(['reward', 'world']);
  });

  it('plays the same reward again on a later ride of the same level', () => {
    const { sounds, count } = rig();
    sounds.update(showing([rewardWindow()], REWARD_LOCK));
    sounds.update(base());
    sounds.update(showing([rewardWindow()], REWARD_LOCK));
    expect(count('reward')).toBe(2);
  });
});
