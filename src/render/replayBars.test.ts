import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from './locale';
import { ReplayBars } from './replayBars';
import { STRINGS } from './strings';
import { REPLAY_BAR_DP } from './utils/replay';

vi.mock('phaser', () => ({}));
const baked = vi.hoisted(() => ({ keys: [] as string[], sizes: [] as { width: number; height: number }[] }));
vi.mock('./canvasTexture', () => ({
  sceneKey: (_scene: unknown, name: string): string => `ride:${name}`,
  addCanvasTexture: (_scene: unknown, key: string, size: { width: number; height: number }): void => {
    baked.keys.push(key);
    baked.sizes.push(size);
  },
}));

class Sprite {
  visible = false;
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  texture: string;
  constructor(texture: string) {
    this.texture = texture;
  }
  setOrigin(): this {
    return this;
  }
  setTint(): this {
    return this;
  }
  setDepth(): this {
    return this;
  }
  setScale(): this {
    return this;
  }
  setVisible(visible: boolean): this {
    this.visible = visible;
    return this;
  }
  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }
  setDisplaySize(width: number, height: number): this {
    this.width = width;
    this.height = height;
    return this;
  }
  setTexture(texture: string): this {
    this.texture = texture;
    return this;
  }
  destroy = vi.fn();
}

const SCREEN = { width: 844, height: 390 };
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const setup = (): { bars: ReplayBars; sprites: Sprite[]; removed: string[] } => {
  const sprites: Sprite[] = [];
  const removed: string[] = [];
  const existing = new Set<string>();
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale: { zoom: 1 },
    textures: {
      exists: (key: string): boolean => existing.has(key) || baked.keys.includes(key),
      remove: (key: string): void => void removed.push(key),
    },
    add: {
      image: (_x: number, _y: number, key: string): Sprite => {
        const sprite = new Sprite(key);
        sprites.push(sprite);
        return sprite;
      },
    },
  };
  return { bars: new ReplayBars(scene as never), sprites, removed };
};

beforeEach(() => {
  baked.keys.length = 0;
  baked.sizes.length = 0;
  vi.stubGlobal('document', {
    createElement: (): object => ({
      getContext: (): object => ({ measureText: (): object => ({ width: 80 }), font: '' }),
    }),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLocale('pl');
});

describe('ReplayBars', () => {
  it('makes nothing while hidden', () => {
    const { bars, sprites } = setup();
    bars.update(false, SCREEN, NO_INSETS);
    expect(sprites).toHaveLength(0);
  });

  it('makes every sprite and the label when warmed, so the first replay frame creates nothing', () => {
    const { bars, sprites } = setup();
    bars.warm();
    expect(sprites).toHaveLength(3);
    expect(sprites.every((s) => !s.visible)).toBe(true);
    const painted = baked.keys.length;
    expect(painted).toBeGreaterThan(0);
    bars.update(true, SCREEN, NO_INSETS);
    expect(sprites).toHaveLength(3);
    expect(baked.keys).toHaveLength(painted);
  });

  it('covers the top and bottom edges with a bar each and centres the label in the top one', () => {
    const { bars, sprites } = setup();
    bars.update(true, SCREEN, NO_INSETS);
    const [top, bottom, label] = sprites;
    expect(sprites.every((s) => s.visible)).toBe(true);
    expect(top).toMatchObject({ x: 0, y: 0, width: SCREEN.width, height: REPLAY_BAR_DP });
    expect(bottom).toMatchObject({
      x: 0,
      y: SCREEN.height - REPLAY_BAR_DP,
      width: SCREEN.width,
      height: REPLAY_BAR_DP,
    });
    expect(label).toMatchObject({ x: SCREEN.width / 2, y: REPLAY_BAR_DP / 2 });
    expect(label?.texture).toContain(STRINGS.replay);
  });

  it('grows the bars by the safe area so the label stays clear of the notch', () => {
    const { bars, sprites } = setup();
    bars.update(true, SCREEN, { ...NO_INSETS, top: 10, bottom: 6 });
    expect(sprites[0]?.height).toBe(REPLAY_BAR_DP + 10);
    expect(sprites[1]?.height).toBe(REPLAY_BAR_DP + 6);
    expect(sprites[2]?.y).toBe(10 + REPLAY_BAR_DP / 2);
  });

  it('hides without destroying and paints nothing again on the next show', () => {
    const { bars, sprites } = setup();
    bars.update(true, SCREEN, NO_INSETS);
    const painted = baked.keys.length;
    bars.update(false, SCREEN, NO_INSETS);
    expect(sprites.every((s) => !s.visible)).toBe(true);
    bars.update(true, SCREEN, NO_INSETS);
    expect(sprites.every((s) => s.visible)).toBe(true);
    expect(baked.keys).toHaveLength(painted);
    expect(sprites).toHaveLength(3);
  });

  it('says Replay in English and frees the Polish label when the language changes', () => {
    const { bars, sprites, removed } = setup();
    bars.update(true, SCREEN, NO_INSETS);
    setLocale('en');
    bars.update(true, SCREEN, NO_INSETS);
    expect(sprites[2]?.texture).toContain('Replay');
    expect(removed.some((key) => key.includes('Powtórka'))).toBe(true);
  });

  it('is 34 dp tall and bakes a label that fits inside it in both languages', () => {
    expect(REPLAY_BAR_DP).toBe(34);
    for (const locale of ['pl', 'en'] as const) {
      setLocale(locale);
      const { bars } = setup();
      bars.update(true, { width: 640, height: 360 }, NO_INSETS);
      const size = baked.sizes.at(-1);
      expect(size?.height).toBeLessThanOrEqual(REPLAY_BAR_DP);
      expect(size?.width).toBeLessThanOrEqual(640);
    }
  });

  it('frees its sprites and label with the scene', () => {
    const { bars, sprites, removed } = setup();
    bars.update(true, SCREEN, NO_INSETS);
    bars.destroy();
    expect(sprites.every((s) => s.destroy.mock.calls.length === 1)).toBe(true);
    expect(removed).toHaveLength(1);
  });
});
