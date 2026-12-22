import { runRagdollTask, type RagdollRequest } from './ragdollTask';

self.addEventListener('message', (event: MessageEvent<RagdollRequest>) => {
  self.postMessage(runRagdollTask(event.data));
});
