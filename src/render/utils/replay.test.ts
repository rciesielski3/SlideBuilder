import { describe, expect, it } from 'vitest';
import { rideDraft } from '../../core';
import { impactLife, REPLAY_IMPACT_LIFE } from './replay';
import { IMPACT_CUE } from './rideEffects';

const run = rideDraft({ pieces: ['straight', 'straight', 'straight', 'straight', 'straight', 'curve-down'] });
if (!run?.crash) throw new Error('expected a ride that falls');
const { crash } = run;
const { crashEnd } = crash;

describe('impactLife', () => {
  it('shortens the impact word inside the replay', () => {
    expect(impactLife(crash, crashEnd - 0.1)).toBe(IMPACT_CUE.life);
    expect(impactLife(crash, crashEnd + 0.1)).toBe(REPLAY_IMPACT_LIFE);
    expect(REPLAY_IMPACT_LIFE).toBeLessThan(IMPACT_CUE.life);
  });
});
