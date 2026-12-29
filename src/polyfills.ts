// build.target only rewrites syntax, so built-ins missing from old Android WebViews (Chromium 85+) are added here
const define = (target: object, name: string, value: unknown): void => {
  if (name in target) return;
  Object.defineProperty(target, name, { value, writable: true, configurable: true });
};

function at(this: ArrayLike<unknown>, index: number): unknown {
  const relative = Math.trunc(index) || 0;
  const k = relative < 0 ? this.length + relative : relative;
  return k < 0 || k >= this.length ? undefined : this[k];
}

function findLast(
  this: ArrayLike<unknown>,
  predicate: (value: unknown, index: number, array: ArrayLike<unknown>) => unknown,
  thisArg?: unknown,
): unknown {
  if (typeof predicate !== 'function') throw new TypeError('predicate is not a function');
  for (let k = this.length - 1; k >= 0; k--) {
    const value = this[k];
    if (predicate.call(thisArg, value, k, this)) return value;
  }
  return undefined;
}

const hasOwn = (object: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(object, key);

// only the numeric radius the game draws with
function roundRect(
  this: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 0,
): void {
  if (radius < 0) throw new RangeError('radius is negative');
  const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
  this.moveTo(x + width / 2, y);
  this.arcTo(x + width, y, x + width, y + height, r);
  this.arcTo(x + width, y + height, x, y + height, r);
  this.arcTo(x, y + height, x, y, r);
  this.arcTo(x, y, x + width, y, r);
  this.closePath();
  this.moveTo(x, y);
}

export const installPolyfills = (): void => {
  define(Array.prototype, 'at', at);
  define(Array.prototype, 'findLast', findLast);
  define(Object, 'hasOwn', hasOwn);
  // workers have no 2D canvas context class
  if (typeof CanvasRenderingContext2D !== 'undefined') {
    define(CanvasRenderingContext2D.prototype, 'roundRect', roundRect);
  }
};

installPolyfills();
