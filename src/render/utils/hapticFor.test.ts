import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS, type SoundEvent } from '../../content/sounds';
import type { HapticKind } from '../../platform/haptics';
import { hapticFor } from './hapticFor';

const TABLE: Record<SoundEvent, HapticKind | undefined> = {
  tap: undefined,
  place: undefined,
  undo: undefined,
  trash: undefined,
  start: undefined,
  takeoff: undefined,
  hopland: 'light',
  feet: 'medium',
  fall: 'medium',
  star1: 'light',
  star2: 'light',
  star3: 'medium',
  reward: 'success',
  world: undefined,
  ride: undefined,
};

describe('hapticFor', () => {
  it.each(SOUND_EVENTS)('gives %s the planned vibration', (event) => {
    expect(hapticFor(event)).toBe(TABLE[event]);
  });

  it('vibrates only for landings, falls, stars and rewards', () => {
    expect(SOUND_EVENTS.filter((event) => hapticFor(event) !== undefined)).toEqual([
      'hopland',
      'feet',
      'fall',
      'star1',
      'star2',
      'star3',
      'reward',
    ]);
  });
});
