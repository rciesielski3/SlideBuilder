import { buildTrack, draftSpec, simulateRide } from '../../core';
import { runRagdollTask, type RagdollWorkerRequest, type RagdollWorkerResponse } from './ragdollTask';

const post = (message: RagdollWorkerResponse): void => {
  self.postMessage(message);
};

const warmRagdollSimulation = (): void => {
  const nodes = buildTrack(draftSpec({ pieces: ['curve-down', 'curve-down', 'curve-down', 'curve-down'] }));
  runRagdollTask({ nodes, ride: simulateRide(nodes) });
};

try {
  warmRagdollSimulation();
  post({ type: 'ready' });
} catch (error) {
  post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
}

self.addEventListener('message', (event: MessageEvent<RagdollWorkerRequest>) => {
  const { requestId, nodes, ride } = event.data;
  try {
    const startedAt = performance.now();
    const crash = runRagdollTask({ nodes, ride });
    post({ type: 'result', requestId, crash, computeMs: performance.now() - startedAt });
  } catch (error) {
    post({ type: 'error', requestId, message: error instanceof Error ? error.message : String(error) });
  }
});
