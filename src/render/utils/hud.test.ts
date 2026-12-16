import { describe, expect, it } from 'vitest';
import { playbackAt, type PieceKind } from '../../core';
import { initialFlow, reduceFlow, type ButtonId, type FlowState } from './flow';
import { hudText, toKmh } from './hud';

const tap = (state: FlowState, button?: ButtonId): FlowState => reduceFlow(state, { type: 'tap', button });

const riding = (...pieces: PieceKind[]): Extract<FlowState, { screen: 'playing' }> => {
  const state = tap(pieces.reduce<FlowState>(tap, initialFlow), 'ride');
  if (state.screen !== 'playing') throw new Error('expected a ride');
  return state;
};

describe('toKmh', () => {
  it('converts metres per second to whole kilometres per hour', () => {
    expect([toKmh(0), toKmh(10), toKmh(10.2), toKmh(15.04)]).toEqual([0, 36, 37, 54]);
  });
});

describe('hudText', () => {
  const flown = riding('straight', 'curve-up', 'bump');
  const { ride, crash } = flown.run;
  const at = (elapsed: number): [string, string] => {
    const playback = playbackAt(ride, crash, elapsed);
    return [playback.phase, hudText({ ...flown, elapsed }).speed];
  };

  it('is empty while building', () => {
    expect(hudText(initialFlow)).toEqual({ label: '', speed: '' });
  });

  it('shows the current speed while riding', () => {
    const sample = ride.samples[Math.floor(ride.samples.length / 2)];
    if (!sample) throw new Error('expected samples');
    expect(sample.speed).toBeGreaterThan(1);
    expect(hudText({ ...flown, elapsed: sample.t + 1e-9 })).toEqual({
      label: '',
      speed: `${String(toKmh(sample.speed))} km/h`,
    });
  });

  it('hides the speed during the crash and its slow motion', () => {
    if (!crash) throw new Error('expected a crash');
    expect(at(ride.time)).toEqual(['crash', '']);
    expect(at(ride.time + crash.crashEnd)).toEqual(['slowmo', '']);
  });

  it('shows the top speed with the result on the score screen', () => {
    const score = tap(flown);
    expect(hudText(score)).toEqual({
      label: `FLEW-OFF  score ${String(flown.run.score)}  top ${String(toKmh(ride.topSpeed))} km/h  (tap to ride again)`,
      speed: '',
    });
  });

  it('hides the speed once a finished ride ends and keeps its top speed for the score', () => {
    const done = riding('straight');
    expect(done.run.ride.outcome).toBe('finished');
    expect(hudText({ ...done, elapsed: done.run.ride.time })).toEqual({ label: '', speed: '' });
    expect(hudText(tap(done)).label).toContain(`FINISHED  score ${String(done.run.score)}  top `);
    expect(hudText(tap(done)).label).toContain(`top ${String(toKmh(done.run.ride.topSpeed))} km/h`);
  });

  it('never draws the live speed and the score label together', () => {
    if (!crash) throw new Error('expected a crash');
    const times = Array.from({ length: 200 }, (_, i) => (i / 199) * (ride.time + 2 * crash.crashEnd));
    const huds = [...times.map((elapsed) => hudText({ ...flown, elapsed })), hudText(tap(flown))];
    expect(huds.filter((hud) => hud.label && hud.speed)).toEqual([]);
  });
});
