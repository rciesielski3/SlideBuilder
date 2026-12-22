import { simulateRagdoll, type Ragdoll, type RideParams, type RideResult, type TrackNode } from '../../core';

export interface RagdollRequest {
  readonly nodes: readonly TrackNode[];
  readonly ride: RideResult;
  readonly params: RideParams;
}

export type RagdollWorkerRequest = { readonly type: 'ragdoll'; readonly requestId: number } & RagdollRequest;

export type RagdollWorkerResponse =
  | { readonly type: 'ready' }
  | {
      readonly type: 'result';
      readonly requestId: number;
      readonly crash: Ragdoll;
      readonly computeMs: number;
    }
  | { readonly type: 'error'; readonly requestId?: number; readonly message: string };

export const runRagdollTask = ({ nodes, ride, params }: RagdollRequest): Ragdoll => {
  const crash = simulateRagdoll(nodes, ride, undefined, params);
  if (!crash) throw new Error('ragdoll requested for a ride without a crash');
  return crash;
};
