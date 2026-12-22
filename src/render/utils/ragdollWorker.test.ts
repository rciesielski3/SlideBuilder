import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTrack, DEMO_TRACK, draftSpec, simulateRagdoll, simulateRide } from '../../core';
import { simulateRagdollInWorker } from './ragdollWorker';
import { runRagdollTask, type RagdollRequest } from '../workers/ragdollTask';

class MockWorker {
  static instance: MockWorker | undefined;
  static throwOnPost = false;
  onmessage: ((this: Worker, event: MessageEvent) => void) | null = null;
  onerror: ((this: AbstractWorker, event: ErrorEvent) => void) | null = null;
  onmessageerror: ((this: Worker, event: MessageEvent) => void) | null = null;
  readonly postMessage = vi.fn<(request: RagdollRequest) => void>(() => {
    if (MockWorker.throwOnPost) throw new Error('request could not be posted');
  });
  readonly terminate = vi.fn();

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    MockWorker.instance = this;
  }
}

const request = (): RagdollRequest => {
  const nodes = buildTrack(draftSpec({ pieces: DEMO_TRACK.pieces }));
  const ride = simulateRide(nodes);
  return { nodes, ride };
};

afterEach(() => {
  vi.unstubAllGlobals();
  MockWorker.instance = undefined;
  MockWorker.throwOnPost = false;
});

describe('simulateRagdollInWorker', () => {
  it('posts the ride data and resolves with the worker result', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const result = runRagdollTask(input);
    const pending = simulateRagdollInWorker(input.nodes, input.ride);
    const worker = MockWorker.instance;

    expect(worker?.url.pathname).toContain('ragdoll.worker.ts');
    expect(worker?.options).toEqual({ type: 'module' });
    expect(worker?.postMessage).toHaveBeenCalledWith(input);

    const onmessage = worker?.onmessage;
    if (worker && onmessage) Reflect.apply(onmessage, worker, [{ data: result } as MessageEvent]);
    await expect(pending).resolves.toEqual(result);
    expect(worker?.terminate).toHaveBeenCalledOnce();
  });

  it('rejects worker errors and terminates the worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const pending = simulateRagdollInWorker(input.nodes, input.ride);
    const worker = MockWorker.instance;

    const onerror = worker?.onerror;
    if (worker && onerror) Reflect.apply(onerror, worker, [{ message: 'worker crashed' } as ErrorEvent]);
    await expect(pending).rejects.toThrow('worker crashed');
    expect(worker?.terminate).toHaveBeenCalledOnce();
  });

  it('rejects unreadable worker messages and terminates the worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const pending = simulateRagdollInWorker(input.nodes, input.ride);
    const worker = MockWorker.instance;

    const onmessageerror = worker?.onmessageerror;
    if (worker && onmessageerror) Reflect.apply(onmessageerror, worker, [{} as MessageEvent]);
    await expect(pending).rejects.toThrow('Ragdoll worker returned an unreadable message');
    expect(worker?.terminate).toHaveBeenCalledOnce();
    expect(worker?.onmessage).toBeNull();
    expect(worker?.onerror).toBeNull();
    expect(worker?.onmessageerror).toBeNull();
  });

  it('rejects a synchronous post failure and terminates the worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    MockWorker.throwOnPost = true;
    const input = request();
    const pending = simulateRagdollInWorker(input.nodes, input.ride);
    const worker = MockWorker.instance;

    await expect(pending).rejects.toThrow('request could not be posted');
    expect(worker?.terminate).toHaveBeenCalledOnce();
    expect(worker?.onmessage).toBeNull();
    expect(worker?.onerror).toBeNull();
    expect(worker?.onmessageerror).toBeNull();
  });

  it('terminates the worker when the request is aborted', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const input = request();
    const controller = new AbortController();
    const pending = simulateRagdollInWorker(input.nodes, input.ride, controller.signal);
    const worker = MockWorker.instance;

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker?.terminate).toHaveBeenCalledOnce();
    expect(worker?.onmessage).toBeNull();
    expect(worker?.onerror).toBeNull();
    expect(worker?.onmessageerror).toBeNull();
  });

  it('returns the deterministic result produced by the worker task', () => {
    const input = request();
    const expected = simulateRagdoll(input.nodes, input.ride);

    expect(runRagdollTask(input)).toEqual(expected);
  });
});
