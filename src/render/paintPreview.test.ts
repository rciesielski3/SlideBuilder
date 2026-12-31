import { beforeEach, describe, expect, it, vi } from 'vitest';
import { themeOf } from '../content/themes';
import { WORLDS } from '../content/worlds';
import { paintPreview } from './paintPreview';
import { css, PALETTE } from './theme';
import { archFrame, PLANES, sunCentre } from './utils/planes';

const spies = vi.hoisted(() => {
  const painter = (): ReturnType<typeof vi.fn> => vi.fn(() => (): void => undefined);
  return {
    paintPlane: painter(),
    paintSun: painter(),
    paintTower: painter(),
    paintProps: painter(),
    paintTrackBack: painter(),
    paintTrackFront: painter(),
    paintSkyArch: painter(),
    paintFigure: vi.fn(),
    paintArt: vi.fn(),
    paintReflection: painter(),
    paintCeiling: painter(),
    paintGlow: painter(),
    paintLode: painter(),
  };
});
vi.mock('./paintBackdrop', () => spies);
vi.mock('./riderArt', () => ({ paintFigure: spies.paintFigure, paintArt: spies.paintArt }));
vi.mock('./paintScenery', async (original) => ({
  ...(await original<typeof import('./paintScenery')>()),
  paintReflection: spies.paintReflection,
}));

interface Recorded {
  readonly calls: unknown[][];
  readonly ctx: CanvasRenderingContext2D;
}

// the canvas of a preview is in device pixels, larger than the dp size the card is laid out in
const pixels = { width: 648, height: 534 };

// every method call and every property set, in order
const recorder = (): Recorded => {
  const calls: unknown[][] = [];
  // a red and a half transparent green pixel
  const image = { data: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128]) };
  const ctx = new Proxy(
    {},
    {
      get: (_t, name): unknown =>
        name === 'canvas'
          ? pixels
          : (...args: unknown[]): unknown => {
              calls.push([name, ...args]);
              return name === 'getImageData' ? image : undefined;
            },
      set: (_t, name, value): boolean => {
        calls.push(['set', name, value]);
        return true;
      },
    },
  ) as CanvasRenderingContext2D;
  return { calls, ctx };
};

const size = { width: 216, height: 178 };
const theme = themeOf(WORLDS[0]?.theme ?? '');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('world card preview', () => {
  it('paints the sky, every plane, the tower, the props and both walls with the theme of the world', () => {
    const { ctx, calls } = recorder();
    paintPreview(theme, size, { muted: false, rider: true })(ctx);
    expect(calls).toContainEqual(['set', 'fillStyle', css(theme.sky)]);
    expect(new Set(spies.paintPlane.mock.calls.map((call: unknown[]) => (call[1] as { id: string }).id))).toEqual(
      new Set(PLANES.map((p) => p.id)),
    );
    for (const painter of [spies.paintTower, spies.paintProps, spies.paintTrackBack, spies.paintTrackFront])
      expect(painter.mock.calls[0]?.[0]).toBe(theme);
  });

  it('seats the rider on an open world only', () => {
    paintPreview(theme, size, { muted: false, rider: true })(recorder().ctx);
    paintPreview(theme, size, { muted: true, rider: false })(recorder().ctx);
    expect(spies.paintFigure).toHaveBeenCalledTimes(1);
  });

  it('puts the rider of a world with a cart over the rail and the cart in front of them', () => {
    const mine = themeOf('mine');
    paintPreview(mine, size, { muted: false, rider: true })(recorder().ctx);
    const order = (spy: ReturnType<typeof vi.fn>): number => spy.mock.invocationCallOrder[0] ?? Number.NaN;
    expect(order(spies.paintTrackFront)).toBeLessThan(order(spies.paintFigure));
    expect(order(spies.paintFigure)).toBeLessThan(order(spies.paintArt));
  });

  it('paints no cart in a world without one', () => {
    paintPreview(theme, size, { muted: false, rider: true })(recorder().ctx);
    expect(spies.paintArt).not.toHaveBeenCalled();
  });

  const named = (calls: readonly unknown[][], name: string): unknown[][] => calls.filter((c) => c[0] === name);

  it('greys a locked preview pixel by pixel over the whole canvas, keeping its alpha', () => {
    const { ctx, calls } = recorder();
    paintPreview(theme, size, { muted: true, rider: false })(ctx);
    expect(named(calls, 'getImageData')).toEqual([['getImageData', 0, 0, pixels.width, pixels.height]]);
    const put = named(calls, 'putImageData');
    expect(put).toEqual([['putImageData', { data: expect.any(Uint8ClampedArray) as unknown }, 0, 0]]);
    expect([...(put[0]?.[1] as ImageData).data]).toEqual([76, 76, 76, 255, 150, 150, 150, 128]);
  });

  it('greys the picture after it is painted and fades it into the card after that', () => {
    const { ctx, calls } = recorder();
    spies.paintTrackFront.mockImplementationOnce(() => (): void => {
      calls.push(['lastPainter']);
    });
    paintPreview(theme, size, { muted: true, rider: false })(ctx);
    const index = (name: string, value?: string): number =>
      calls.findIndex((c) => c[0] === name && (value === undefined || (c[1] === 'fillStyle' && c[2] === value)));
    const order = [
      index('lastPainter'),
      index('getImageData'),
      index('putImageData'),
      index('set', css(PALETTE.lockedWorld)),
      calls.findLastIndex((c) => c[0] === 'fillRect'),
    ];
    expect(order[0]).toBeGreaterThanOrEqual(0);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('never relies on a blend mode, which some Android WebViews ignore', () => {
    for (const muted of [true, false]) {
      const { ctx, calls } = recorder();
      paintPreview(theme, size, { muted, rider: false })(ctx);
      expect(calls.some((c) => c[1] === 'globalCompositeOperation' || c[1] === 'filter')).toBe(false);
    }
  });

  it('never reads back an open preview', () => {
    const { ctx, calls } = recorder();
    paintPreview(theme, size, { muted: false, rider: true })(ctx);
    expect(named(calls, 'getImageData')).toEqual([]);
    expect(named(calls, 'putImageData')).toEqual([]);
  });
});

describe('world card sun', () => {
  const themes = WORLDS.map((w) => themeOf(w.theme));
  const at = (anchor: string): typeof theme => themes.find((t) => t.sunAt.anchor === anchor) ?? theme;
  // the card paints a 330 dp wide screen whose horizon is 22 dp above its bottom edge
  const screen = { width: 330, height: (size.height * 330) / size.width };

  it.each(['top', 'horizon'])('places a sun anchored to the %s as the game does', (anchor) => {
    const shown = at(anchor);
    const { ctx, calls } = recorder();
    paintPreview(shown, size, { muted: false, rider: false })(ctx);
    const sun = sunCentre(shown.sunAt, screen, screen.height - 22);
    const half = shown.sunAt.size / 2;
    expect(calls).toContainEqual(['translate', sun.x - half, sun.y - half]);
  });

  it('paints the sky arch behind the sun, under the sun it belongs to', () => {
    const arched = themeOf('rainbow');
    const { ctx, calls } = recorder();
    paintPreview(arched, size, { muted: false, rider: false })(ctx);
    expect(spies.paintSkyArch.mock.invocationCallOrder[0]).toBeLessThan(
      spies.paintSun.mock.invocationCallOrder[0] ?? 0,
    );
    const sun = sunCentre(arched.sunAt, screen, screen.height - 22);
    const { skyArch, stripes = [] } = arched;
    if (!skyArch) throw new Error('no arch');
    const { centre } = archFrame(skyArch, stripes.length);
    expect(calls).toContainEqual(['translate', sun.x - centre.x, sun.y + skyArch.below - centre.y]);
  });

  it.each([
    ['with a sky arch after the far bank and before the near one', themeOf('rainbow'), 'farHills', 'nearHills'],
    ['without one after the low clouds and before the high ones', at('top'), 'clouds', 'highClouds'],
  ])('paints the sun of a theme %s', (_name, shown, behind, ahead) => {
    paintPreview(shown, size, { muted: false, rider: false })(recorder().ctx);
    const orders = (id: string): number[] =>
      spies.paintPlane.mock.calls.flatMap((call: unknown[], i) =>
        (call[1] as { id: string }).id === id ? [spies.paintPlane.mock.invocationCallOrder[i] ?? 0] : [],
      );
    const suns = [spies.paintSun, ...(shown.skyArch ? [spies.paintSkyArch] : [])].map(
      (spy) => spy.mock.invocationCallOrder[0] ?? 0,
    );
    for (const painted of suns) {
      expect(painted).toBeGreaterThan(Math.max(...orders(behind)));
      expect(painted).toBeLessThan(Math.min(...orders(ahead)));
    }
  });

  it('paints no sky arch for a theme without one', () => {
    paintPreview(at('top'), size, { muted: false, rider: false })(recorder().ctx);
    expect(spies.paintSkyArch).not.toHaveBeenCalled();
  });

  it('paints the reflection over the water and before the fence, only where there is water', () => {
    paintPreview(at('top'), size, { muted: false, rider: false })(recorder().ctx);
    expect(spies.paintReflection).not.toHaveBeenCalled();
    paintPreview(at('horizon'), size, { muted: false, rider: false })(recorder().ctx);
    const planeOrder = (id: string): number => {
      const i = spies.paintPlane.mock.calls.findLastIndex((call: unknown[]) => (call[1] as { id: string }).id === id);
      return spies.paintPlane.mock.invocationCallOrder[i] ?? 0;
    };
    const reflected = spies.paintReflection.mock.invocationCallOrder[0] ?? 0;
    expect(reflected).toBeGreaterThan(planeOrder('nearHills'));
    expect(reflected).toBeLessThan(planeOrder('fence'));
  });
});
