type Op = readonly [op: 'fill' | 'stroke' | 'save' | 'restore' | 'clip', path: string, style: string];

class FakePath2D {
  readonly parts: string[];
  constructor(d?: string | FakePath2D) {
    this.parts = d === undefined ? [] : [typeof d === 'string' ? d : d.parts.join('|')];
  }
  ellipse(...args: number[]): void {
    this.parts.push(`E${args.join(',')}`);
  }
}

/** A canvas context that only writes down what is filled and stroked, for tests that compare two drawings. */
export const recordPaint = (paint: (ctx: CanvasRenderingContext2D) => void): readonly Op[] => {
  const globals = globalThis as unknown as { Path2D?: unknown };
  const before = globals.Path2D;
  globals.Path2D = FakePath2D;
  const ops: Op[] = [];
  const state: Record<string, string | number | undefined> = {};
  const ctx = new Proxy(state, {
    get: (target, prop: string): unknown => {
      if (prop === 'fill' || prop === 'stroke') {
        return (path: FakePath2D): void => {
          const style =
            prop === 'fill'
              ? `fill ${String(target.fillStyle)} a${String(target.globalAlpha ?? 1)}`
              : `stroke ${String(target.strokeStyle)} ${String(target.lineWidth)} ${String(target.lineCap)} ${String(target.lineJoin)}`;
          ops.push([prop, path.parts.join('|'), style]);
        };
      }
      if (prop === 'save' || prop === 'restore') return (): void => void ops.push([prop, '', '']);
      if (prop === 'clip') return (path: FakePath2D): void => void ops.push([prop, path.parts.join('|'), '']);
      return target[prop];
    },
    set: (target, prop: string, value: string | number): boolean => {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  try {
    paint(ctx);
  } finally {
    globals.Path2D = before;
  }
  return ops;
};

/** A painted spot: everything within `r` of it is covered. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

type XY = readonly [number, number];

const SAMPLES = 16;

// an SVG arc of a circle: the centre lies on the chord's normal, on the side the two flags pick
const arc = (from: XY, to: XY, radius: number, large: number, sweep: number): XY[] => {
  const [dx, dy] = [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2];
  const half = Math.hypot(dx, dy);
  const r = Math.max(radius, half);
  const off = ((large === sweep ? -1 : 1) * Math.sqrt(r * r - half * half)) / half;
  const c: XY = [from[0] + dx - off * dy, from[1] + dy + off * dx];
  const start = Math.atan2(from[1] - c[1], from[0] - c[0]);
  const turn = Math.atan2(to[1] - c[1], to[0] - c[0]) - start;
  const span = turn + (sweep === 1 && turn < 0 ? Math.PI * 2 : sweep === 0 && turn > 0 ? -Math.PI * 2 : 0);
  return Array.from({ length: SAMPLES + 1 }, (_, i): XY => {
    const a = start + span * (i / SAMPLES);
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  });
};

const curve = (a: XY, b: XY, c: XY): XY[] =>
  Array.from({ length: SAMPLES + 1 }, (_, i): XY => {
    const t = i / SAMPLES;
    const at = (k: 0 | 1): number => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * b[k] + t ** 2 * c[k];
    return [at(0), at(1)];
  });

// only what the rider's drawings use: M H V L Q q h, circular arcs, Z and ellipses
const segments = (path: string): XY[][] => {
  const tokens = path.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const found: XY[][] = [];
  let i = 0;
  let command = '';
  let here: XY = [0, 0];
  let start: XY = here;
  const next = (): number => Number(tokens[i++]);
  const to = (points: XY[]): void => {
    found.push(points);
    here = points.at(-1) ?? here;
  };
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i] ?? '')) command = tokens[i++] ?? '';
    const [x, y] = here;
    if (command === 'M') {
      here = [next(), next()];
      start = here;
    } else if (command === 'H') to([here, [next(), y]]);
    else if (command === 'h') to([here, [x + next(), y]]);
    else if (command === 'V') to([here, [x, next()]]);
    else if (command === 'L') to([here, [next(), next()]]);
    else if (command === 'Q') to(curve(here, [next(), next()], [next(), next()]));
    else if (command === 'q') to(curve(here, [x + next(), y + next()], [x + next(), y + next()]));
    else if (command === 'A') {
      const [radius, , , large, sweep] = [next(), next(), next(), next(), next()];
      to(arc(here, [next(), next()], radius, large, sweep));
    } else if (command === 'Z') to([here, start]);
    else if (command === 'E') {
      const [cx, cy, rx, ry] = [next(), next(), next(), next()];
      i += 3;
      found.push(
        Array.from({ length: SAMPLES * 4 + 1 }, (_, k): XY => {
          const a = (Math.PI * 2 * k) / (SAMPLES * 4);
          return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
        }),
      );
    } else throw new Error(`cannot read the path ${path}`);
  }
  return found;
};

/** Where a drawing leaves paint, stroke widths included; what is clipped stays inside an already painted shape. */
export const paintedSpots = (paint: (ctx: CanvasRenderingContext2D) => void): readonly Spot[] => {
  const spots: Spot[] = [];
  let clipped = false;
  for (const [op, path, style] of recordPaint(paint)) {
    if (op === 'clip') clipped = true;
    if (op === 'restore') clipped = false;
    if (clipped || (op !== 'fill' && op !== 'stroke')) continue;
    const [, , width, cap] = style.split(' ');
    const half = op === 'stroke' ? Number(width) / 2 : 0;
    for (const points of segments(path)) {
      const [a, b] = [points[0], points.at(-1)];
      if (op === 'stroke' && cap === 'butt' && a && b) {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const n: XY = [((a[1] - b[1]) / length) * half, ((b[0] - a[0]) / length) * half];
        for (const [x, y] of [a, b]) spots.push({ x: x + n[0], y: y + n[1], r: 0 }, { x: x - n[0], y: y - n[1], r: 0 });
      } else {
        for (const [x, y] of points) spots.push({ x, y, r: half });
      }
    }
  }
  return spots;
};
