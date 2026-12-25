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
