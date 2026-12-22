import { describe, expect, it } from 'vitest';
import { buildTrack, DEFAULT_RIDE, simulateRide, TRACK_START } from '../../core';
import { runRagdollTask } from './ragdollTask';

const nodes = buildTrack({ ...TRACK_START, pieces: ['straight'] });

describe('runRagdollTask', () => {
  it('computes the ragdoll of a finisher who falls at the track end', () => {
    const ride = simulateRide(nodes, { ...DEFAULT_RIDE, startSpeed: 20 });
    expect(ride.dismount?.result).toBe('fell');
    expect(runRagdollTask({ nodes, ride, params: DEFAULT_RIDE }).frames.length).toBeGreaterThan(1);
  });

  it('rejects a ride that landed on its feet', () => {
    const ride = simulateRide(nodes);
    expect(ride.dismount?.result).toBe('landed');
    expect(() => runRagdollTask({ nodes, ride, params: DEFAULT_RIDE })).toThrow(
      'ragdoll requested for a ride without a crash',
    );
  });
});
