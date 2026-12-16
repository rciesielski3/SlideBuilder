import { describe, expect, it, vi } from 'vitest';
import { buttonLayout } from '../utils/layout';
import { HINT_EVENT, RideScene } from './RideScene';

const publishState = vi.hoisted(() =>
  vi.fn<(state: { pieceCount: number; screen: string; outcome?: string; crashMs?: number }) => void>(),
);

vi.mock('../debugState', () => ({ publishState, logCrashTime: vi.fn() }));
vi.mock('../draw', () => ({ drawBar: vi.fn(), drawButtons: vi.fn(), drawRider: vi.fn(), drawWorld: vi.fn() }));
vi.mock('phaser', () => {
  type Listener = (...args: unknown[]) => void;
  class EventEmitter {
    private readonly listeners = new Map<string, Set<Listener>>();
    on(name: string, listener: Listener): void {
      this.listeners.set(name, (this.listeners.get(name) ?? new Set()).add(listener));
    }
    once(name: string, listener: Listener): void {
      this.on(name, listener);
    }
    off(name: string, listener: Listener): void {
      this.listeners.get(name)?.delete(listener);
    }
    emit(name: string, ...args: unknown[]): void {
      this.listeners.get(name)?.forEach((listener) => {
        listener(...args);
      });
    }
    listenerCount(name: string): number {
      return this.listeners.get(name)?.size ?? 0;
    }
  }
  const text = {
    setOrigin: (): object => text,
    setText: (): object => text,
    setWordWrapWidth: (): object => text,
    setPosition: (): object => text,
  };
  const timer = { remove: vi.fn() };
  class Scene {
    readonly events = new EventEmitter();
    readonly input = new EventEmitter();
    readonly scale = Object.assign(new EventEmitter(), { width: 844, height: 390 });
    readonly game = { events: new EventEmitter() };
    readonly add = { graphics: (): object => ({ clear: vi.fn() }), text: (): object => text };
    readonly time = { delayedCall: (): typeof timer => timer };
    readonly timer = timer;
  }
  return { Scene, Scenes: { Events: { SHUTDOWN: 'shutdown' } } };
});

interface Emitter {
  emit: (name: string, ...args: unknown[]) => void;
  listenerCount: (name: string) => number;
}

interface FakeScene {
  create: () => void;
  events: Emitter;
  input: Emitter;
  scale: Emitter;
  game: { events: Emitter };
  timer: { remove: () => void };
}

const start = (): FakeScene => {
  const scene = new RideScene() as unknown as FakeScene;
  scene.create();
  return scene;
};

describe('RideScene', () => {
  it('leaves no listeners or timers behind on shutdown', () => {
    const scene = start();
    const listeners = (): number[] => [
      scene.input.listenerCount('pointerup'),
      scene.scale.listenerCount('resize'),
      scene.game.events.listenerCount(HINT_EVENT),
    ];
    scene.game.events.emit(HINT_EVENT, 'hint', 100);
    expect(listeners()).toEqual([1, 1, 1]);
    scene.events.emit('shutdown');
    expect(listeners()).toEqual([0, 0, 0]);
    expect(scene.timer.remove).toHaveBeenCalled();
  });

  it.each([
    ['publishes', 'flew off', ['straight', 'curve-up', 'bump'], true],
    ['publishes no', 'finished', ['straight'], false],
  ] as const)('%s crash time for a ride that %s', (_verb, _outcome, pieces, crashed) => {
    const scene = start();
    for (const id of [...pieces, 'ride']) {
      const button = buttonLayout('build', { width: 844, height: 390 }).find((b) => b.id === id);
      if (!button) throw new Error(`no ${id} button`);
      scene.input.emit('pointerup', { x: button.x, y: button.y, wasCanceled: false, getDistance: () => 0 });
    }
    const published = publishState.mock.lastCall?.[0];
    expect(published).toMatchObject({ screen: 'playing', outcome: crashed ? 'flew-off' : 'finished' });
    expect(published && 'crashMs' in published).toBe(crashed);
  });

  it('presses a button on a tap but not on a cancelled pointer', () => {
    const scene = start();
    const [straight] = buttonLayout('build', { width: 844, height: 390 });
    if (!straight) throw new Error('expected buttons');
    const release = (wasCanceled: boolean): void => {
      scene.input.emit('pointerup', { x: straight.x, y: straight.y, wasCanceled, getDistance: () => 0 });
    };
    release(true);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 0 }));
    release(false);
    expect(publishState).toHaveBeenLastCalledWith(expect.objectContaining({ pieceCount: 1 }));
  });
});
