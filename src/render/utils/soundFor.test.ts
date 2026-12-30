import { describe, expect, it } from 'vitest';
import type { SoundEvent } from '../../content/sounds';
import { PIECES, type PieceKind } from '../../core';
import { initialFlow } from '../testFixtures';
import { reduceFlow, type ButtonId, type FlowEvent, type FlowState } from './flow';
import type { MenuEvent } from './menuFlow';
import { flowSound, menuSound } from './soundFor';

const SILENT = ['working', 'pricesLoaded', 'bought', 'restored', 'leaveArea'] as const;

const SAMPLES: Record<MenuEvent['type'], MenuEvent> = {
  play: { type: 'play' },
  world: { type: 'world', worldId: 'w' },
  level: { type: 'level', index: 0 },
  nextWorld: { type: 'nextWorld' },
  openWorld: { type: 'openWorld', worldId: 'w' },
  mapPage: { type: 'mapPage', page: 1 },
  back: { type: 'back' },
  settings: { type: 'settings' },
  askReset: { type: 'askReset' },
  reset: { type: 'reset' },
  about: { type: 'about' },
  look: { type: 'look' },
  keys: { type: 'keys' },
  retryPrices: { type: 'retryPrices' },
  restore: { type: 'restore' },
  working: { type: 'working' },
  leaveArea: { type: 'leaveArea' },
  buy: { type: 'buy', packId: 'p' },
  pricesLoaded: { type: 'pricesLoaded', outcome: { status: 'unavailable' } },
  bought: { type: 'bought', outcome: { status: 'failed' } },
  restored: { type: 'restored', outcome: { status: 'unavailable' } },
  lookTab: { type: 'lookTab', tab: 'head' },
  lookPage: { type: 'lookPage', page: 1 },
  wear: { type: 'wear', id: 'x' },
  locked: { type: 'locked', id: 'x' },
  useKey: { type: 'useKey' },
  wearColour: { type: 'wearColour', colour: 'red' },
  page: { type: 'page', page: 'privacy' },
  gate: { type: 'gate' },
  erase: { type: 'erase' },
  submit: { type: 'submit' },
  digit: { type: 'digit', digit: '1' },
  open: { type: 'open', link: 'privacy' },
  language: { type: 'language', locale: 'en' },
  toggle: { type: 'toggle', setting: 'sound' },
};

describe('menuSound', () => {
  it.each(Object.values(SAMPLES).map((event) => [event.type, event] as const))(
    'maps %s to a tap or to silence',
    (type, event) => {
      expect(menuSound(event)).toBe((SILENT as readonly string[]).includes(type) ? undefined : 'tap');
    },
  );
});

const tap = (state: FlowState, button?: ButtonId): FlowEvent => ({ type: 'tap', button: button ?? undefined });
const soundOf = (state: FlowState, event: FlowEvent, dialogChanged = false): SoundEvent | undefined =>
  flowSound(state, event, reduceFlow(state, event), dialogChanged);

describe('flowSound', () => {
  it.each((Object.keys(PIECES) as PieceKind[]).map((kind) => [kind]))(
    'places %s with the place sound',
    (kind: PieceKind) => {
      expect(soundOf(initialFlow, tap(initialFlow, kind))).toBe('place');
    },
  );

  it('does not place a piece the level will not take', () => {
    let state = initialFlow;
    for (let i = 0; i < 30; i += 1) state = reduceFlow(state, tap(state, 'straight'));
    expect(soundOf(state, tap(state, 'straight'))).toBeUndefined();
  });

  it('undoes with the undo sound and says nothing on an empty track', () => {
    const one = reduceFlow(initialFlow, tap(initialFlow, 'straight'));
    expect(soundOf(one, tap(one, 'undo'))).toBe('undo');
    expect(soundOf(initialFlow, tap(initialFlow, 'undo'))).toBeUndefined();
  });

  it('clears a short track with the trash sound and says nothing on an empty one', () => {
    const one = reduceFlow(initialFlow, tap(initialFlow, 'straight'));
    expect(soundOf(one, tap(one, 'clear'))).toBe('trash');
    expect(soundOf(initialFlow, tap(initialFlow, 'clear'))).toBeUndefined();
  });

  it('taps to open the clear question and trashes when it is confirmed, not when it is cancelled', () => {
    let long = initialFlow;
    for (let i = 0; i < 3; i += 1) long = reduceFlow(long, tap(long, 'straight'));
    expect(soundOf(long, tap(long, 'clear'))).toBe('tap');
    const asking = reduceFlow(long, tap(long, 'clear'));
    expect(soundOf(asking, tap(asking, 'confirm'))).toBe('trash');
    expect(soundOf(asking, tap(asking, 'cancel'))).toBe('tap');
    expect(soundOf(asking, { type: 'back' })).toBe('tap');
  });

  it('starts with the start sound only and not on a disabled ride button', () => {
    const one = reduceFlow(initialFlow, tap(initialFlow, 'straight'));
    expect(soundOf(one, tap(one, 'ride'))).toBe('start');
    expect(soundOf(initialFlow, tap(initialFlow, 'ride'))).toBeUndefined();
  });

  it('is silent for a tap on nothing, for ticks and for a back that changes nothing', () => {
    expect(soundOf(initialFlow, tap(initialFlow))).toBeUndefined();
    expect(soundOf(initialFlow, { type: 'tick', dt: 1 })).toBeUndefined();
    expect(soundOf(initialFlow, { type: 'crashFailed' })).toBeUndefined();
    expect(soundOf(initialFlow, { type: 'back' })).toBeUndefined();
  });

  it('taps for the reward window buttons only when the window changed', () => {
    expect(soundOf(initialFlow, tap(initialFlow, 'later'), true)).toBe('tap');
    expect(soundOf(initialFlow, tap(initialFlow, 'wear'), true)).toBe('tap');
    expect(soundOf(initialFlow, tap(initialFlow, 'go'), true)).toBe('tap');
    expect(soundOf(initialFlow, tap(initialFlow, 'later'), false)).toBeUndefined();
  });

  it('stays silent for Levels and Build on a result that is not ready yet and taps once it is', () => {
    const one = reduceFlow(initialFlow, tap(initialFlow, 'straight'));
    const playing = reduceFlow(one, tap(one, 'ride'));
    const score = reduceFlow(playing, tap(playing));
    expect(score.screen).toBe('score');
    for (const button of ['levels', 'build', 'next'] as const)
      expect(soundOf(score, tap(score, button))).toBeUndefined();
    const ready = reduceFlow(score, { type: 'tick', dt: 60 });
    expect(soundOf(ready, tap(ready, 'build'))).toBe('tap');
    expect(soundOf(ready, tap(ready, 'levels'))).toBe('tap');
  });

  it('is silent for the tap that skips the ride', () => {
    const one = reduceFlow(initialFlow, tap(initialFlow, 'straight'));
    const playing = reduceFlow(one, tap(one, 'ride'));
    expect(soundOf(playing, tap(playing))).toBeUndefined();
  });
});
