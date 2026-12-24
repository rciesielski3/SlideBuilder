import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Gauge } from './gauge';
import { STRINGS } from './strings';
import { PALETTE } from './theme';
import { GAUGE, GAUGE_RED_KMH, gaugeAngle } from './utils/gauge';

const textures = vi.hoisted(() => ({ added: [] as string[] }));

vi.mock('phaser', () => ({}));
vi.mock('./canvasTexture', () => ({
  sceneKey: (_scene: unknown, name: string): string => `ride:${name}`,
  addCanvasTexture: (_scene: unknown, key: string): void => {
    textures.added.push(key);
  },
}));

class Fake {
  text = '';
  visible = true;
  x = 0;
  y = 0;
  scale = 1;
  destroyed = false;
  readonly setText = vi.fn((value: string) => {
    this.text = value;
    return this;
  });
  readonly clear = vi.fn();
  readonly lineStyle = vi.fn((): this => this);
  readonly beginPath = vi.fn((): this => this);
  readonly arc = vi.fn((): this => this);
  readonly strokePath = vi.fn((): this => this);
  setOrigin(): this {
    return this;
  }
  setDepth(): this {
    return this;
  }
  setScale(scale: number): this {
    this.scale = scale;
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
  destroy(): void {
    this.destroyed = true;
  }
}

interface Setup {
  gauge: Gauge;
  scene: { scale: { zoom: number }; textures: { remove: ReturnType<typeof vi.fn> } };
  texts: Fake[];
  images: Fake[];
  graphics: Fake;
}

const area = { x: 10, y: 200, width: 104, height: 104 };

const setup = (zoom = 1): Setup => {
  const texts: Fake[] = [];
  const images: Fake[] = [];
  const graphics = new Fake();
  const made = (list: Fake[]): Fake => {
    const fake = new Fake();
    list.push(fake);
    return fake;
  };
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale: { zoom },
    textures: { remove: vi.fn() },
    add: { text: (): Fake => made(texts), image: (): Fake => made(images), graphics: (): Fake => graphics },
  };
  return { gauge: new Gauge(scene as never), scene, texts, images, graphics };
};

describe('Gauge', () => {
  beforeEach(() => {
    textures.added.length = 0;
  });

  it('stays hidden and creates nothing while there is no speed', () => {
    const { gauge, texts, images } = setup();
    gauge.update(undefined, area);
    expect(texts).toHaveLength(0);
    expect(images).toHaveLength(0);
    expect(textures.added).toEqual([]);
  });

  it('bakes the dial once and shows the integer speed with the unit centred in the area', () => {
    const { gauge, texts, images } = setup();
    for (const kmh of [3, 4, 5, 20]) gauge.update(kmh, area);
    expect(textures.added).toEqual(['ride:gauge']);
    const [value, label] = texts;
    expect(value?.text).toBe('20');
    expect(label?.text).toBe(STRINGS.speedUnit);
    expect(images[0]).toMatchObject({ visible: true, x: 62, y: 252 });
    expect(value).toMatchObject({ visible: true, x: 62 });
    expect(label?.y).toBeGreaterThan(value?.y ?? Infinity);
  });

  it('relabels the unit when the language changes', () => {
    const { gauge, texts } = setup();
    gauge.update(10, area);
    const before = texts[1]?.text;
    const spy = vi.spyOn(STRINGS, 'speedUnit', 'get').mockReturnValue('mph');
    gauge.update(10, area);
    expect(before).not.toBe('mph');
    expect(texts[1]?.text).toBe('mph');
    spy.mockRestore();
  });

  it('redraws the value arc only when the whole km/h changes and reuses the same texts', () => {
    const { gauge, texts, graphics } = setup();
    gauge.update(12, area);
    gauge.update(12, area);
    gauge.update(12, area);
    expect(graphics.clear).toHaveBeenCalledTimes(1);
    expect(texts[0]?.setText).toHaveBeenCalledTimes(1);
    gauge.update(13, area);
    expect(graphics.clear).toHaveBeenCalledTimes(2);
    expect(texts[0]?.setText).toHaveBeenLastCalledWith('13');
    expect(texts).toHaveLength(2);
  });

  it('strokes the arc from the start of the scale to the speed in the zone colour', () => {
    const { gauge, graphics } = setup();
    const cases: [number, number][] = [
      [29, PALETTE.go],
      [30, PALETTE.track],
      [GAUGE_RED_KMH - 1, PALETTE.track],
      [GAUGE_RED_KMH, PALETTE.fail],
    ];
    for (const [kmh, colour] of cases) {
      gauge.update(kmh, area);
      expect(graphics.lineStyle).toHaveBeenLastCalledWith(GAUGE.arcWidth, colour);
      expect(graphics.arc).toHaveBeenLastCalledWith(0, 0, GAUGE.arcRadius, gaugeAngle(0), gaugeAngle(kmh));
    }
  });

  it('draws no arc at a standstill but still shows zero', () => {
    const { gauge, texts, graphics } = setup();
    gauge.update(0, area);
    expect(graphics.clear).toHaveBeenCalledTimes(1);
    expect(graphics.strokePath).not.toHaveBeenCalled();
    expect(texts[0]?.text).toBe('0');
  });

  it('moves with the area, e.g. a safe-area inset, and not on other frames', () => {
    const { gauge, texts, images } = setup();
    gauge.update(5, area);
    gauge.update(5, { ...area, x: area.x + 24 });
    expect(images[0]?.x).toBe(86);
    expect(texts[0]?.x).toBe(86);
    expect(images[0]?.y).toBe(252);
  });

  it('hides every part when the speed goes away and shows them again after', () => {
    const { gauge, texts, images, graphics } = setup();
    gauge.update(5, area);
    gauge.update(undefined, area);
    expect([images[0]?.visible, graphics.visible, ...texts.map((t) => t.visible)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    gauge.update(5, area);
    expect([images[0]?.visible, graphics.visible, ...texts.map((t) => t.visible)]).toEqual([true, true, true, true]);
    expect(texts[0]?.text).toBe('5');
  });

  it('rebuilds at the new density when the zoom changes', () => {
    const { gauge, scene, images } = setup(1);
    gauge.update(5, area);
    scene.scale.zoom = 0.5;
    gauge.update(5, area);
    expect(images).toHaveLength(2);
    expect(images[0]?.destroyed).toBe(true);
    expect(images[1]?.scale).toBe(0.5);
    expect(scene.textures.remove).toHaveBeenCalledWith('ride:gauge');
  });

  it('frees the objects and the texture when destroyed', () => {
    const { gauge, scene, texts, images, graphics } = setup();
    gauge.update(5, area);
    gauge.destroy();
    expect(images[0]?.destroyed).toBe(true);
    expect(graphics.destroyed).toBe(true);
    expect(texts.every((t) => t.destroyed)).toBe(true);
    expect(scene.textures.remove).toHaveBeenCalledWith('ride:gauge');
    gauge.destroy();
    expect(scene.textures.remove).toHaveBeenCalledTimes(1);
  });
});
