import { describe, expect, it } from 'vitest';
import { playbackAt, rideDraft, SLOWMO_SPEED, SLOWMO_WINDOW } from '../../core';
import { impactLife, ragdollTimeAt, REPLAY_IMPACT_LIFE } from './replay';
import { IMPACT_CUE } from './rideEffects';

const run = rideDraft({ pieces: ['straight', 'straight', 'straight', 'straight', 'straight', 'curve-down'] });
if (!run?.crash) throw new Error('expected a ride that falls');
const { ride, crash } = run;
const { crashEnd } = crash;
const slowFrom = crashEnd - SLOWMO_WINDOW;
const replayLength = SLOWMO_WINDOW / SLOWMO_SPEED;

describe('ragdollTimeAt', () => {
  it('follows the live fall until it ends', () => {
    expect(ragdollTimeAt(crash, 0.3)).toBe(0.3);
  });

  it('replays the last window of the fall at slow-motion speed', () => {
    expect(ragdollTimeAt(crash, crashEnd)).toBeCloseTo(slowFrom, 9);
    expect(ragdollTimeAt(crash, crashEnd + 1)).toBeCloseTo(slowFrom + SLOWMO_SPEED, 9);
  });

  it('gives nothing once the replay is over', () => {
    expect(ragdollTimeAt(crash, crashEnd + replayLength + 0.01)).toBeUndefined();
  });

  it('is on the same clock as the playback phases of the core', () => {
    const phaseAt = (since: number): string => playbackAt(ride, crash, ride.time + since).phase;
    for (const since of [0.5, crashEnd + 0.2, crashEnd + replayLength - 0.05, crashEnd + replayLength + 0.05]) {
      const slow = ragdollTimeAt(crash, since) !== undefined && since >= crashEnd;
      expect(phaseAt(since) === 'slowmo').toBe(slow);
    }
  });
});

describe('impactLife', () => {
  it('shortens the impact word inside the replay', () => {
    expect(impactLife(crash, crashEnd - 0.1)).toBe(IMPACT_CUE.life);
    expect(impactLife(crash, crashEnd + 0.1)).toBe(REPLAY_IMPACT_LIFE);
    expect(REPLAY_IMPACT_LIFE).toBeLessThan(IMPACT_CUE.life);
  });
});
