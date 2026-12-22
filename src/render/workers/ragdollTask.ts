import { simulateRagdoll, type Ragdoll, type RideResult, type TrackNode } from '../../core';

export interface RagdollRequest {
  readonly nodes: readonly TrackNode[];
  readonly ride: RideResult;
}

export const runRagdollTask = ({ nodes, ride }: RagdollRequest): Ragdoll => {
  const crash = simulateRagdoll(nodes, ride);
  if (!crash) throw new Error('ragdoll requested for a ride without a crash');
  return crash;
};
