import { beforeEach, describe, expect, it, vi } from 'vitest';
import { themeOf } from '../content/themes';
import { WORLDS } from '../content/worlds';
import { paintPreview } from './paintPreview';
import { css, PALETTE } from './theme';
import { PLANES, sunCentre } from './utils/planes';

const spies = vi.hoisted(() => {
  const painter = (): ReturnType<typeof vi.fn> => vi.fn(() => (): void => undefined);
  return {
    paintPlane: painter(),
    paintSun: painter(),
    paintTower: painter(),
    paintProps: painter(),
    paintTrackBack: painter(),
    paintTrackFront: painter(),
    paintFigure: vi.fn(),
    paintReflection: painter(),
  };
});
vi.mock('./paintBackdrop', () => spies);
vi.mock('./riderArt', () => ({ paintFigure: spies.paintFigure }));
vi.mock('./paintScenery', async (original) => ({
  ...(await original<typeof import('./paintScenery')>()),
  paintReflection: spies.paintReflection,
}));

interface Recorded {
  readonly calls: unknown[][];
  readonly ctx: CanvasRenderingContext2D;
}

// every method call and every property set, in order
const recorder = (): Recorded => {
  const calls: unknown[][] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, name): unknown =>
        name === 'canvas'
          ? {}
          : (...args: unknown[]): void => {
              calls.push([name, ...args]);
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

  it('takes the colour out of a locked preview once, as it is baked, and fades it into the card', () => {
    const muted = recorder();
    paintPreview(theme, size, { muted: true, rider: false })(muted.ctx);
    const blends = muted.calls.filter((c) => c[0] === 'set' && c[1] === 'globalCompositeOperation').map((c) => c[2]);
    expect(blends).toEqual(['saturation', 'source-over']);
    expect(muted.calls).toContainEqual(['set', 'fillStyle', css(PALETTE.lockedWorld)]);
    const open = recorder();
    paintPreview(theme, size, { muted: false, rider: true })(open.ctx);
    expect(open.calls.some((c) => c[1] === 'globalCompositeOperation')).toBe(false);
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
