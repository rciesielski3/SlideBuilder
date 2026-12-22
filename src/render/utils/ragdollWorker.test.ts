import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTrack, DEFAULT_RIDE, draftSpec, simulateRagdoll, simulateRide } from '../../core';
import { createRagdollWorker } from './ragdollWorker';
import {
  runRagdollTask,
  type RagdollRequest,
  type RagdollWorkerRequest,
  type RagdollWorkerResponse,
} from '../workers/ragdollTask';

class MockWorker {
  static instance: MockWorker | undefined;
  static throwOnPost = false;
  onmessage: ((this: Worker, event: MessageEvent<RagdollWorkerResponse>) => void) | null = null;
  onerror: ((this: AbstractWorker, event: ErrorEvent) => void) | null = null;
  onmessageerror: ((this: Worker, event: MessageEvent) => void) | null = null;
  readonly postMessage = vi.fn<(request: RagdollWorkerRequest) => void>(() => {
    if (MockWorker.throwOnPost) throw new Error('request could not be posted');
  });
  readonly terminate = vi.fn();

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    MockWorker.instance = this;
  }

  respond(data: RagdollWorkerResponse): void {
    const handler = this.onmessage;
    if (handler) Reflect.apply(handler, this, [{ data } as MessageEvent<RagdollWorkerResponse>]);
  }
}

const request = (): RagdollRequest => {
  const nodes = buildTrack(draftSpec({ pieces: ['curve-down', 'curve-down', 'curve-down', 'curve-down'] }));
  const ride = simulateRide(nodes);
  return { nodes, ride, params: DEFAULT_RIDE };
};

const ready = (worker: MockWorker): void => {
  worker.respond({ type: 'ready' });
};

afterEach(() => {
  vi.unstubAllGlobals();
  MockWorker.instance = undefined;
  MockWorker.throwOnPost = false;
});

describe('createRagdollWorker', () => {
  it('queues requests until the worker is warm and reuses it with increasing request IDs', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const first = client.request(input.nodes, input.ride, input.params);
    const second = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;

    expect(worker?.url.pathname).toContain('ragdoll.worker.ts');
    expect(worker?.options).toEqual({ type: 'module' });
    expect(worker?.postMessage).not.toHaveBeenCalled();
    if (!worker) throw new Error('expected a worker');
    ready(worker);

    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    expect(worker.postMessage.mock.calls.map(([message]) => message.requestId)).toEqual([
      first.requestId,
      second.requestId,
    ]);
    expect(second.requestId).toBeGreaterThan(first.requestId);

    const crash = runRagdollTask(input);
    worker.respond({ type: 'result', requestId: first.requestId, crash, computeMs: 12 });
    worker.respond({ type: 'result', requestId: second.requestId, crash, computeMs: 14 });
    await expect(first.result).resolves.toMatchObject({ requestId: first.requestId, crash, computeMs: 12 });
    await expect(second.result).resolves.toMatchObject({ requestId: second.requestId, crash, computeMs: 14 });
    expect(worker.terminate).not.toHaveBeenCalled();

    client.shutdown();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('ignores responses with stale or unknown request IDs', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    ready(worker);
    worker.respond({ type: 'result', requestId: pending.requestId - 1, crash: runRagdollTask(input), computeMs: 1 });

    let settled = false;
    void pending.result.finally(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    const crash = runRagdollTask(input);
    worker.respond({ type: 'result', requestId: pending.requestId, crash, computeMs: 12 });
    await expect(pending.result).resolves.toMatchObject({ requestId: pending.requestId, crash });
    client.shutdown();
  });

  it('rejects request errors without terminating the reusable worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    ready(worker);
    worker.respond({ type: 'error', requestId: pending.requestId, message: 'ragdoll failed' });

    await expect(pending.result).rejects.toThrow('ragdoll failed');
    expect(worker.terminate).not.toHaveBeenCalled();
    client.shutdown();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects worker startup failures and future requests explicitly', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    worker.respond({ type: 'error', message: 'Planck warm-up failed' });

    await expect(pending.result).rejects.toThrow('Planck warm-up failed');
    await expect(client.request(input.nodes, input.ride, input.params).result).rejects.toThrow('Planck warm-up failed');
    expect(worker.terminate).not.toHaveBeenCalled();
    client.shutdown();
  });

  it('rejects pending work after an uncaught worker error without terminating early', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker?.onerror) throw new Error('expected a worker error handler');
    Reflect.apply(worker.onerror, worker, [{ message: 'worker crashed' } as ErrorEvent]);

    await expect(pending.result).rejects.toThrow('worker crashed');
    await expect(client.request(input.nodes, input.ride, input.params).result).rejects.toThrow('worker crashed');
    expect(worker.terminate).not.toHaveBeenCalled();
    client.shutdown();
  });

  it('rejects pending work after an unreadable worker message without terminating early', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker?.onmessageerror) throw new Error('expected a message error handler');
    Reflect.apply(worker.onmessageerror, worker, [{} as MessageEvent]);

    await expect(pending.result).rejects.toThrow('Ragdoll worker returned an unreadable message');
    expect(worker.terminate).not.toHaveBeenCalled();
    client.shutdown();
  });

  it('rejects a synchronous post failure without terminating the worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    MockWorker.throwOnPost = true;
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    ready(worker);

    await expect(pending.result).rejects.toThrow('request could not be posted');
    expect(worker.terminate).not.toHaveBeenCalled();
    client.shutdown();
  });

  it('rejects pending requests and terminates only when explicitly shut down', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const client = createRagdollWorker();
    const pending = client.request(input.nodes, input.ride, input.params);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    const rejection = expect(pending.result).rejects.toThrow('shut down');

    client.shutdown();

    await rejection;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('returns the deterministic result produced by the worker task', () => {
    const input = request();
    const expected = simulateRagdoll(input.nodes, input.ride);

    expect(runRagdollTask(input)).toEqual(expected);
    expect(runRagdollTask(input)).toEqual(expected);
  });
});

describe('ragdoll request params', () => {
  it('posts the ride params to the worker', () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const params = { ...DEFAULT_RIDE, gravity: 20 };
    const client = createRagdollWorker();
    void client.request(input.nodes, input.ride, params).result.catch(() => undefined);
    const worker = MockWorker.instance;
    if (!worker) throw new Error('expected a worker');
    ready(worker);

    expect(worker.postMessage.mock.calls[0]?.[0].params).toBe(params);
  });

  it('simulates the task with the requested gravity', () => {
    const input = request();
    const heavy = { ...DEFAULT_RIDE, gravity: DEFAULT_RIDE.gravity * 2 };
    expect(runRagdollTask({ ...input, params: heavy })).toEqual(
      simulateRagdoll(input.nodes, input.ride, undefined, heavy),
    );
    expect(runRagdollTask({ ...input, params: heavy })).not.toEqual(runRagdollTask(input));
  });
});
