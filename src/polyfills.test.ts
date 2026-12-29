import { afterEach, describe, expect, it, vi } from 'vitest';
import { installPolyfills } from './polyfills';

type AnyFunction = (...args: unknown[]) => unknown;

// the runner may use these built-ins itself, so the native one is back before any assertion
const polyfillOf = (target: object, name: string): { fn: AnyFunction; descriptor: PropertyDescriptor } => {
  const native = Object.getOwnPropertyDescriptor(target, name);
  if (!native) throw new Error(`no native ${name}`);
  Reflect.deleteProperty(target, name);
  let installed: PropertyDescriptor | undefined;
  try {
    installPolyfills();
    installed = Object.getOwnPropertyDescriptor(target, name);
  } finally {
    Object.defineProperty(target, name, native);
  }
  if (!installed || installed.value === native.value) throw new Error(`${name} was not polyfilled`);
  return { fn: installed.value as AnyFunction, descriptor: installed };
};

const HIDDEN = { enumerable: false, writable: true, configurable: true };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Array.prototype.at', () => {
  const { fn, descriptor } = polyfillOf(Array.prototype, 'at');

  it('is added as a hidden, replaceable method', () => {
    expect(descriptor).toMatchObject(HIDDEN);
  });

  it.each([0, 1, 2, 3, -1, -3, -4, 1.7, -1.7, -0, NaN, Infinity, -Infinity])('matches native at index %s', (index) => {
    const list = ['a', 'b', 'c'];
    expect(fn.call(list, index)).toBe(list.at(index));
  });

  it('returns undefined for an empty array', () => {
    expect([fn.call([], 0), fn.call([], -1)]).toEqual([undefined, undefined]);
  });
});

describe('Array.prototype.findLast', () => {
  const { fn, descriptor } = polyfillOf(Array.prototype, 'findLast');

  it('is added as a hidden, replaceable method', () => {
    expect(descriptor).toMatchObject(HIDDEN);
  });

  it('returns the last match, or undefined', () => {
    const odd = (n: unknown): boolean => Number(n) % 2 === 1;
    expect(fn.call([1, 2, 3, 4], odd)).toBe(3);
    expect(fn.call([2, 4], odd)).toBeUndefined();
    expect(fn.call([], odd)).toBeUndefined();
  });

  it('visits holes from the end and passes thisArg, index and array', () => {
    // eslint-disable-next-line no-sparse-arrays -- holes are the case under test
    const list = [1, , 3];
    const thisArg = {};
    const seen: unknown[][] = [];
    fn.call(
      list,
      function (this: unknown, ...args: unknown[]) {
        seen.push([this === thisArg, ...args]);
        return false;
      },
      thisArg,
    );
    expect(seen).toEqual([
      [true, 3, 2, list],
      [true, undefined, 1, list],
      [true, 1, 0, list],
    ]);
  });

  it('throws for a predicate that is not a function, even on an empty array', () => {
    expect(() => fn.call([], 'no')).toThrow(TypeError);
  });
});

describe('Object.hasOwn', () => {
  const { fn, descriptor } = polyfillOf(Object, 'hasOwn');

  it('is added as a hidden, replaceable method', () => {
    expect(descriptor).toMatchObject(HIDDEN);
  });

  it('sees own keys only', () => {
    const object = { own: undefined };
    expect([fn(object, 'own'), fn(object, 'toString'), fn(Object.create(object), 'own')]).toEqual([true, false, false]);
  });

  it.each([null, undefined])('throws for %s', (value) => {
    expect(() => fn(value, 'a')).toThrow(TypeError);
  });
});

describe('CanvasRenderingContext2D.prototype.roundRect', () => {
  class FakeContext {
    readonly calls: unknown[][] = [];
    moveTo(...args: number[]): void {
      this.calls.push(['moveTo', ...args]);
    }
    arcTo(...args: number[]): void {
      this.calls.push(['arcTo', ...args]);
    }
    closePath(): void {
      this.calls.push(['closePath']);
    }
  }

  const installed = (): AnyFunction => {
    vi.stubGlobal('CanvasRenderingContext2D', class extends FakeContext {});
    installPolyfills();
    return Reflect.get(CanvasRenderingContext2D.prototype, 'roundRect') as AnyFunction;
  };

  const draw = (...args: number[]): unknown[][] => {
    const context = new FakeContext();
    installed().call(context, ...args);
    return context.calls;
  };

  it('is added as a hidden, replaceable method', () => {
    installed();
    expect(Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'roundRect')).toMatchObject(HIDDEN);
  });

  it('draws one closed subpath and leaves the pen at the corner, without beginning a new path', () => {
    expect(draw(10, 20, 40, 30, 5)).toEqual([
      ['moveTo', 30, 20],
      ['arcTo', 50, 20, 50, 50, 5],
      ['arcTo', 50, 50, 10, 50, 5],
      ['arcTo', 10, 50, 10, 20, 5],
      ['arcTo', 10, 20, 50, 20, 5],
      ['closePath'],
      ['moveTo', 10, 20],
    ]);
  });

  it.each([
    [40, 10, 99, 5],
    [8, 32, 99, 4],
    [40, 30, 0, 0],
  ])('clamps the radius of a %s by %s box from %s to %s', (width, height, radius, expected) => {
    expect(draw(0, 0, width, height, radius)[1]?.[5]).toBe(expected);
  });

  it('throws for a negative radius', () => {
    expect(() => draw(0, 0, 10, 10, -1)).toThrow(RangeError);
  });

  it('keeps a native method', () => {
    const native = vi.fn();
    vi.stubGlobal(
      'CanvasRenderingContext2D',
      class {
        roundRect = undefined;
      },
    );
    Reflect.set(CanvasRenderingContext2D.prototype, 'roundRect', native);
    installPolyfills();
    expect(Reflect.get(CanvasRenderingContext2D.prototype, 'roundRect')).toBe(native);
  });

  it('is skipped where there is no 2D context, as in a worker', () => {
    vi.stubGlobal('CanvasRenderingContext2D', undefined);
    expect(installPolyfills).not.toThrow();
  });
});

describe('native built-ins', () => {
  it.each([
    [Array.prototype, 'at'],
    [Array.prototype, 'findLast'],
    [Object, 'hasOwn'],
  ])('are not replaced (%#)', (target, name) => {
    const native: unknown = Reflect.get(target, name);
    installPolyfills();
    expect(Reflect.get(target, name)).toBe(native);
  });
});
