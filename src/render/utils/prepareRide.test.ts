import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTEXT, DEMO_TRACK, rideDraft } from '../../core';
import { prepareRide } from './prepareRide';

describe('prepareRide', () => {
  it('prepares the synchronous run without computing a crash', () => {
    const draft = { pieces: DEMO_TRACK.pieces };
    const expected = rideDraft(draft, DEFAULT_CONTEXT);
    if (!expected) throw new Error('expected a ride');

    expect(prepareRide(draft, DEFAULT_CONTEXT)).toEqual({ ...expected, crash: undefined });
  });

  it('does not prepare an empty draft', () => {
    expect(prepareRide({ pieces: [] }, DEFAULT_CONTEXT)).toBeUndefined();
  });
});
