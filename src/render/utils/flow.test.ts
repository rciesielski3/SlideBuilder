import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE, MAX_PIECES, playbackAt, type PieceKind } from '../../core';
import {
  CONFIRM_CLEAR_PIECES,
  DISMOUNT_LINGER,
  initialFlow,
  isEnabled,
  isScoreReady,
  reduceFlow,
  SCORE_DWELL,
  type ButtonId,
  type FlowState,
} from './flow';

const back = (state: FlowState): FlowState => reduceFlow(state, { type: 'back' });

const tap = (state: FlowState, button?: ButtonId): FlowState => reduceFlow(state, { type: 'tap', button });
const tick = (state: FlowState, dt: number): FlowState => reduceFlow(state, { type: 'tick', dt });
const built = (...pieces: PieceKind[]): FlowState => pieces.reduce<FlowState>(tap, initialFlow);
const CRASH_PIECES = ['curve-down', 'curve-down', 'curve-down', 'curve-down'] as const;
const riding = (...pieces: PieceKind[]): Extract<FlowState, { screen: 'playing' }> => {
  const state = tap(built(...pieces), 'ride');
  if (state.screen !== 'playing') throw new Error('expected playback');
  return state;
};

const FELL_PIECES = ['straight', 'straight', 'straight', 'straight', 'curve-down', 'straight'] as const;
const flying = riding(...CRASH_PIECES);
const { ride, crash } = flying.run;
if (!crash) throw new Error('crash fixture must fly off');
const phases = [
  ['ride', ride.time / 2],
  ['crash', ride.time + crash.crashEnd / 2],
  ['slowmo', ride.time + crash.crashEnd + 0.5],
] as const;
const skipped = tap(flying);
const score = tick(skipped, SCORE_DWELL);

describe('build screen', () => {
  it('starts empty', () => {
    expect(initialFlow).toEqual({ screen: 'build', draft: { pieces: [] } });
  });

  it('adds and undoes pieces', () => {
    expect(built('straight', 'bump').draft.pieces).toEqual(['straight', 'bump']);
    expect(tap(built('straight', 'bump'), 'undo').draft.pieces).toEqual(['straight']);
  });

  it('starts playback from zero on Ride', () => {
    expect(flying).toMatchObject({ screen: 'playing', elapsed: 0, draft: { pieces: CRASH_PIECES } });
  });

  it('ignores Ride while the draft is empty', () => {
    expect(tap(initialFlow, 'ride')).toBe(initialFlow);
  });

  it('ignores undo on empty and pieces past the limit', () => {
    const full = built(...Array.from({ length: MAX_PIECES }, (): PieceKind => 'straight'));
    expect(tap(initialFlow, 'undo')).toBe(initialFlow);
    expect(tap(full, 'bump')).toBe(full);
  });

  it('ignores taps outside the buttons, the Build button and passing time', () => {
    const state = built('straight');
    expect(tap(state)).toBe(state);
    expect(tap(state, 'build')).toBe(state);
    expect(tap(state, 'replay')).toBe(state);
    expect(tick(state, 100)).toBe(state);
  });
});

describe('clearing the draft', () => {
  const few = built('straight', 'bump');
  const many = built('straight', 'bump', 'straight');
  const confirming = tap(many, 'clear');

  it('clears at once below the confirmation threshold', () => {
    expect(CONFIRM_CLEAR_PIECES).toBe(3);
    expect(tap(built('straight'), 'clear')).toEqual(initialFlow);
    expect(tap(few, 'clear')).toEqual(initialFlow);
  });

  it('asks first from the threshold up and keeps the track meanwhile', () => {
    expect(confirming).toEqual({ screen: 'build', draft: many.draft, confirmingClear: true });
  });

  it('clears on confirm', () => {
    expect(tap(confirming, 'confirm')).toEqual(initialFlow);
  });

  it('keeps the track on cancel and on back', () => {
    expect(tap(confirming, 'cancel')).toEqual(many);
    expect(back(confirming)).toEqual(many);
  });

  it('ignores everything but confirm and cancel while asking', () => {
    for (const button of [undefined, 'straight', 'undo', 'ride', 'clear', 'build'] as const) {
      expect(tap(confirming, button)).toBe(confirming);
    }
    expect(tick(confirming, 1)).toBe(confirming);
  });

  it('ignores clear on an empty draft and stray confirm, cancel and back', () => {
    expect(tap(initialFlow, 'clear')).toBe(initialFlow);
    expect(tap(many, 'confirm')).toBe(many);
    expect(tap(many, 'cancel')).toBe(many);
    expect(back(many)).toBe(many);
  });

  it('leaves playback and score to back-button handling elsewhere', () => {
    expect(back(flying)).toBe(flying);
    expect(back(score)).toBe(score);
  });

  it('can clear again after cancelling', () => {
    expect(tap(tap(confirming, 'cancel'), 'clear')).toEqual(confirming);
  });
});

describe('playback', () => {
  it('advances with time', () => {
    expect(tick(tick(flying, 0.25), 0.25)).toMatchObject({ screen: 'playing', elapsed: 0.5 });
  });

  it.each(phases)('goes straight to the score on any tap during the %s', (phase, elapsed) => {
    const state = tick(flying, elapsed);
    if (state.screen !== 'playing') throw new Error('expected playback');
    expect(playbackAt(ride, crash, state.elapsed).phase).toBe(phase);
    for (const button of [undefined, 'straight', 'undo', 'ride', 'build', 'replay'] as const) {
      expect(tap(state, button)).toEqual(skipped);
    }
  });

  it('reaches the score by itself when the crash playback ends', () => {
    expect(tick(flying, 1000)).toEqual(skipped);
  });

  it('reaches the score by itself after a ride without a crash', () => {
    const state = riding('straight');
    expect(state.run.crash).toBeUndefined();
    expect(tick(state, state.run.ride.time + DISMOUNT_LINGER)).toMatchObject({ screen: 'score' });
  });

  it('keeps the standing rider on screen for a moment after a landing', () => {
    const state = riding('straight');
    expect(state.run.ride.dismount?.result).toBe('landed');
    expect(tick(state, state.run.ride.time + DISMOUNT_LINGER - 0.01).screen).toBe('playing');
  });

  it('waits for the ragdoll of a rider who falls after finishing', () => {
    const base = riding('straight');
    const fell = { ...base.run.ride, dismount: { ...(base.run.ride.dismount as object), result: 'fell' as const } };
    const pending = { ...base, run: { ...base.run, ride: fell, crash: undefined } } as FlowState;
    expect(tick(pending, fell.time + 5)).toMatchObject({ screen: 'playing', elapsed: fell.time });
  });

  it('goes to the score instead of waiting when the ragdoll can never arrive', () => {
    const base = riding('straight');
    const fell = { ...base.run.ride, dismount: { ...(base.run.ride.dismount as object), result: 'fell' as const } };
    const pending = { ...base, run: { ...base.run, ride: fell, crash: undefined } } as FlowState;
    const failed = reduceFlow(pending, { type: 'crashFailed' });
    expect(failed).toMatchObject({ screen: 'playing', crashFailed: true });
    expect(tick(failed, fell.time - 0.01).screen).toBe('playing');
    expect(tick(failed, fell.time + 0.01).screen).toBe('score');
  });

  it('ignores a ragdoll failure outside playback', () => {
    const state = built('straight');
    expect(reduceFlow(state, { type: 'crashFailed' })).toBe(state);
  });

  it('holds a fallen finisher at the take-off until the ragdoll arrives and then plays it to the score', () => {
    const state = riding(...FELL_PIECES);
    const { ride: fell, crash } = state.run;
    expect(fell).toMatchObject({ outcome: 'finished', dismount: { result: 'fell' } });
    if (!crash) throw new Error('expected a ragdoll');
    const pending = { ...state, run: { ...state.run, crash: undefined } };
    expect(tick(pending, fell.time + 100)).toMatchObject({ screen: 'playing', elapsed: fell.time });
    expect(tick(state, fell.time + 1).screen).toBe('playing');
    expect(tick(state, fell.time + crash.crashEnd + 1000).screen).toBe('score');
  });

  it('holds at the crash frame until the ragdoll is ready', () => {
    const pending: Extract<FlowState, { screen: 'playing' }> = {
      ...flying,
      run: { ...flying.run, crash: undefined },
    };
    const held = tick(pending, pending.run.ride.time + 1);

    expect(held).toMatchObject({ screen: 'playing', elapsed: pending.run.ride.time });

    if (held.screen !== 'playing') throw new Error('expected held playback');
    const lastRideSample = held.run.ride.samples.at(-1);
    if (!lastRideSample) throw new Error('expected a final ride sample');
    expect(playbackAt(held.run.ride, held.run.crash, held.elapsed)).toMatchObject({
      phase: 'done',
      rider: { x: lastRideSample.x, y: lastRideSample.y, heading: lastRideSample.heading },
    });
    expect(tick(held, 1)).toMatchObject({ screen: 'playing', elapsed: held.run.ride.time });

    const ready = { ...held, run: flying.run };
    expect(tick(ready, 0.01)).toMatchObject({ screen: 'playing', elapsed: pending.run.ride.time + 0.01 });
  });
});

describe('playback timing', () => {
  const FRAME = 1 / 60;
  const longest: FlowState = {
    ...flying,
    run: { ...flying.run, crash: undefined, ride: { ...ride, outcome: 'timeout', time: DEFAULT_RIDE.maxTime } },
  };

  it('plays a ride at the time cap to its very end and can still be skipped', () => {
    const late = tick(longest, DEFAULT_RIDE.maxTime - FRAME);
    expect(late.screen).toBe('playing');
    expect(tick(late, FRAME).screen).toBe('score');
    expect(tap(late).screen).toBe('score');
  });

  it('reaches the score after one very long frame without restarting', () => {
    const state = tick(flying, Number.MAX_SAFE_INTEGER);
    expect(state).toEqual(skipped);
    expect(tap(tick(state, Number.MAX_SAFE_INTEGER))).toMatchObject({ screen: 'playing', elapsed: 0 });
  });
});

describe('score screen', () => {
  it.each([undefined, 'straight', 'undo', 'ride', 'replay'] as const)(
    'rides the same run again on a tap on %s',
    (button) => {
      const again = tap(score, button);
      expect(again).toMatchObject({ screen: 'playing', elapsed: 0, draft: flying.draft });
      expect(again.screen === 'playing' && again.run).toBe(flying.run);
    },
  );

  it('goes back to build with the track kept on Build', () => {
    expect(tap(score, 'build')).toEqual({ screen: 'build', draft: flying.draft });
  });

  it('rides the edited track, not the old run, after Build', () => {
    const edited = tap(tap(tap(score, 'build'), 'undo'), 'ride');
    if (edited.screen !== 'playing') throw new Error('expected playback');
    expect(edited.draft.pieces).toEqual(CRASH_PIECES.slice(0, -1));
    expect(edited.run.nodes.length).toBeLessThan(flying.run.nodes.length);
  });

  it.each([undefined, 'build', 'replay'] as const)('ignores the second tap of a double tap on %s', (button) => {
    expect(tap(skipped, button)).toBe(skipped);
    const almost = tick(skipped, SCORE_DWELL - 0.01);
    expect(tap(almost, button)).toBe(almost);
  });

  it('ignores a tap right after playback ended by itself', () => {
    const ended = tick(flying, 1000);
    expect(isScoreReady(ended)).toBe(false);
    expect(tap(ended)).toBe(ended);
  });

  it('accepts taps once the dwell has passed frame by frame', () => {
    let state = skipped;
    for (let frame = 0; frame <= SCORE_DWELL * 60; frame++) state = tick(state, 1 / 60);
    expect(SCORE_DWELL).toBe(0.5);
    expect(isScoreReady(state)).toBe(true);
    expect(tap(state)).toMatchObject({ screen: 'playing', elapsed: 0 });
  });

  it('stops counting once ready', () => {
    expect(tick(score, 100)).toBe(score);
  });
});

describe('isEnabled', () => {
  const full = built(...Array.from({ length: MAX_PIECES }, (): PieceKind => 'straight')).draft;
  const some = built('straight').draft;

  it('disables Ride and Undo while the draft is empty', () => {
    expect([isEnabled('ride', initialFlow.draft), isEnabled('undo', initialFlow.draft)]).toEqual([false, false]);
    expect([isEnabled('ride', some), isEnabled('undo', some)]).toEqual([true, true]);
  });

  it('disables the pieces once the draft is full', () => {
    expect([isEnabled('bump', some), isEnabled('bump', full), isEnabled('undo', full)]).toEqual([true, false, true]);
  });

  it('enables Clear only with pieces and always the confirmation buttons', () => {
    expect([isEnabled('clear', initialFlow.draft), isEnabled('clear', some)]).toEqual([false, true]);
    expect([isEnabled('confirm', initialFlow.draft), isEnabled('cancel', initialFlow.draft)]).toEqual([true, true]);
  });

  it('keeps Build and replay available', () => {
    expect([isEnabled('build', initialFlow.draft), isEnabled('replay', initialFlow.draft)]).toEqual([true, true]);
  });
});
