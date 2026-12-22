import type { Ragdoll, RideParams, RideResult, TrackNode } from '../../core';
import type { RagdollWorkerRequest, RagdollWorkerResponse } from '../workers/ragdollTask';

export interface RagdollWorkerResult {
  readonly requestId: number;
  readonly crash: Ragdoll;
  readonly computeMs: number;
  readonly readyAtMs: number;
}

export interface RagdollWorkerRequestHandle {
  readonly requestId: number;
  readonly result: Promise<RagdollWorkerResult>;
}

export interface RagdollWorkerClient {
  request(nodes: readonly TrackNode[], ride: RideResult, params: RideParams): RagdollWorkerRequestHandle;
  shutdown(): void;
}

interface PendingRequest {
  readonly message: RagdollWorkerRequest;
  readonly resolve: (result: RagdollWorkerResult) => void;
  readonly reject: (error: Error) => void;
}

let nextRequestId = 1;

const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

export const createRagdollWorker = (): RagdollWorkerClient => {
  const worker = new Worker(new URL('../workers/ragdoll.worker.ts', import.meta.url), { type: 'module' });
  const pending = new Map<number, PendingRequest>();
  let ready = false;
  let failure: Error | undefined;
  let stopped = false;

  const rejectPending = (error: Error): void => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };

  const fail = (error: Error): void => {
    failure = error;
    rejectPending(error);
  };

  const post = (requestId: number): void => {
    const request = pending.get(requestId);
    if (!request) return;
    try {
      worker.postMessage(request.message);
    } catch (error) {
      pending.delete(requestId);
      request.reject(toError(error));
    }
  };

  worker.onmessage = ({ data }: MessageEvent<RagdollWorkerResponse>): void => {
    if (data.type === 'ready') {
      if (ready || failure || stopped) return;
      ready = true;
      for (const requestId of pending.keys()) post(requestId);
      return;
    }
    if (data.type === 'error') {
      if (data.requestId === undefined) {
        fail(new Error(data.message));
        return;
      }
      const request = pending.get(data.requestId);
      if (!request) return;
      pending.delete(data.requestId);
      request.reject(new Error(data.message));
      return;
    }
    const request = pending.get(data.requestId);
    if (!request) return;
    pending.delete(data.requestId);
    request.resolve({
      requestId: data.requestId,
      crash: data.crash,
      computeMs: data.computeMs,
      readyAtMs: performance.now(),
    });
  };
  worker.onerror = (event: ErrorEvent): void => {
    fail(new Error(event.message || 'Ragdoll worker failed'));
  };
  worker.onmessageerror = (): void => {
    fail(new Error('Ragdoll worker returned an unreadable message'));
  };

  return {
    request: (nodes, ride, params): RagdollWorkerRequestHandle => {
      const requestId = nextRequestId++;
      const message: RagdollWorkerRequest = { type: 'ragdoll', requestId, nodes, ride, params };
      const result = new Promise<RagdollWorkerResult>((resolve, reject) => {
        if (stopped) {
          reject(new Error('Ragdoll worker has been shut down'));
          return;
        }
        if (failure) {
          reject(failure);
          return;
        }
        pending.set(requestId, { message, resolve, reject });
        if (ready) post(requestId);
      });
      return { requestId, result };
    },
    shutdown: (): void => {
      if (stopped) return;
      stopped = true;
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      rejectPending(new Error('Ragdoll worker shut down before the request completed'));
      worker.terminate();
    },
  };
};
