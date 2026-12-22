import type { Ragdoll, RideResult, TrackNode } from '../../core';
import type { RagdollRequest } from '../workers/ragdollTask';

export const simulateRagdollInWorker = (
  nodes: readonly TrackNode[],
  ride: RideResult,
  signal?: AbortSignal,
): Promise<Ragdoll> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/ragdoll.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = (): void => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      signal?.removeEventListener('abort', handleAbort);
      worker.terminate();
    };
    const handleAbort = (): void => {
      cleanup();
      reject(new DOMException('Ragdoll worker request was aborted', 'AbortError'));
    };

    worker.onmessage = ({ data }: MessageEvent<Ragdoll>): void => {
      cleanup();
      resolve(data);
    };
    worker.onerror = (event: ErrorEvent): void => {
      cleanup();
      reject(new Error(event.message || 'Ragdoll worker failed'));
    };
    worker.onmessageerror = (): void => {
      cleanup();
      reject(new Error('Ragdoll worker returned an unreadable message'));
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
    if (signal?.aborted) {
      handleAbort();
      return;
    }

    try {
      worker.postMessage({ nodes, ride } satisfies RagdollRequest);
    } catch (error) {
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
