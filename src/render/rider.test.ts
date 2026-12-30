import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, buildTrack, TRACK_START } from '../core';
import { DEPTH } from './backdrop';
import { Rider, RIDER_DEPTH } from './rider';
import { cartDeckFigure } from './utils/cart';
import { deckFigure, DRAW_ORDER, riderRadius, type Figure } from './utils/riderPose';
import { MAX_BUILD_SCALE, type ViewTransform } from './utils/view';

vi.mock('phaser', () => ({}));

const view: ViewTransform = { scale: 30, toScreen: ({ x, y }) => ({ x: x * 30, y: -y * 30 }) };

interface FakeImage {
  key: string;
  depth: number;
  visible: boolean;
  position: [number, number];
  rotation: number;
  scale: number;
  destroyed: boolean;
  depthCalls: number;
}

interface Setup {
  rider: Rider;
  images: FakeImage[];
  keys: Set<string>;
  screen: { zoom: number };
}

const setup = (): Setup => {
  const images: FakeImage[] = [];
  const keys = new Set<string>();
  const image = (_x: number, _y: number, key: string): object => {
    const fake: FakeImage = {
      key,
      depth: 0,
      visible: true,
      position: [0, 0],
      rotation: 0,
      scale: 1,
      destroyed: false,
      depthCalls: 0,
    };
    images.push(fake);
    const self: object = new Proxy(fake, {
      get: (target, prop: string): unknown => {
        if (prop === 'setDepth')
          return (depth: number): object => {
            target.depth = depth;
            target.depthCalls += 1;
            return self;
          };
        if (prop === 'setVisible')
          return (visible: boolean): object => {
            target.visible = visible;
            return self;
          };
        if (prop === 'setPosition')
          return (x: number, y: number): object => {
            target.position = [x, y];
            return self;
          };
        if (prop === 'setRotation')
          return (rotation: number): object => {
            target.rotation = rotation;
            return self;
          };
        if (prop === 'setScale')
          return (factor: number): object => {
            target.scale = factor;
            return self;
          };
        if (prop === 'setTexture')
          return (next: string): object => {
            target.key = next;
            return self;
          };
        if (prop === 'destroy')
          return (): void => {
            target.destroyed = true;
          };
        return (): object => self;
      },
    });
    return self;
  };
  const screen = { zoom: 0.5 };
  const scene = {
    sys: { settings: { key: 'ride' } },
    scale: screen,
    textures: {
      addCanvas: (key: string): void => void keys.add(key),
      remove: (key: string): void => void keys.delete(key),
    },
    add: { image },
  };
  return { rider: new Rider(scene as never), images, keys, screen };
};

const [start] = buildTrack({ ...TRACK_START, pieces: [] });
if (!start) throw new Error('no start node');
const seated = deckFigure(start, view.scale);
const parts = seated.kind === 'standing' ? undefined : seated.parts;
if (!parts) throw new Error('no parts');

/** The images of the parts in drawing order, the spare leg and the standing figure left out. */
const partImages = (images: FakeImage[]): FakeImage[] =>
  DRAW_ORDER.map((name) => {
    const found = images.find((i) => i.key === `ride:rider:${name}`);
    if (!found) throw new Error(`no ${name}`);
    return found;
  });

const landing: Figure = {
  kind: 'seated',
  parts,
  landing: { farLeg: { x: 1, y: 2, angle: 0.5 }, headScale: 1.2 },
};

const shown = (images: FakeImage[]): [string, number][] => images.filter((i) => i.visible).map((i) => [i.key, i.depth]);

class FakePath {
  ellipse(): void {
    return;
  }
}

beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: (): object => ({
      getContext: (): object => ({
        scale: vi.fn(),
        setTransform: vi.fn(),
        clearRect: vi.fn(),
        translate: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        clip: vi.fn(),
      }),
    }),
  });
  vi.stubGlobal('Path2D', FakePath);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Rider', () => {
  it('layers the rider between the track walls while seated and above them once off the slide', () => {
    expect(RIDER_DEPTH.seated).toBeGreaterThan(DEPTH.trackBack);
    expect(RIDER_DEPTH.seated).toBeLessThan(DEPTH.trackFront);
    for (const depth of [RIDER_DEPTH.ragdoll, RIDER_DEPTH.standing]) {
      expect(depth).toBeGreaterThan(DEPTH.trackFront);
      expect(depth).toBeLessThan(0);
    }
  });

  it('shows the parts for a seated or ragdoll figure and only the standing art after a landing', () => {
    const { rider, images } = setup();
    rider.draw(seated, view);
    expect(shown(images)).toEqual(DRAW_ORDER.map((n) => [`ride:rider:${n}`, RIDER_DEPTH.seated]));

    rider.draw({ kind: 'ragdoll', parts }, view);
    expect(shown(images)).toEqual(
      DRAW_ORDER.map((n) => [n === 'head' ? 'ride:rider:headSurprised' : `ride:rider:${n}`, RIDER_DEPTH.ragdoll]),
    );

    const standing: Figure = { kind: 'standing', at: start };
    rider.draw(standing, view);
    expect(shown(images)).toEqual([['ride:rider:standing', RIDER_DEPTH.standing]]);
  });

  it('places and turns each part with its pose', () => {
    const { rider, images } = setup();
    rider.draw(seated, view);
    const found = partImages(images);
    DRAW_ORDER.forEach((name, i) => {
      const { x, y } = view.toScreen(parts[name]);
      expect(found[i]?.position).toEqual([x, y]);
      expect(found[i]?.rotation).toBe(-parts[name].angle);
    });
    rider.draw({ kind: 'standing', at: start }, view);
    const feet = view.toScreen(start);
    expect(images.at(-1)?.position).toEqual([feet.x, feet.y]);
  });

  it('scales the art with the rider radius, down to its floor', () => {
    const { rider, images } = setup();
    const scaleAt = (scale: number): number => {
      rider.draw(seated, { ...view, scale });
      return images[0]?.scale ?? 0;
    };
    expect(scaleAt(60) / scaleAt(30)).toBeCloseTo(riderRadius(60) / riderRadius(30), 9);
    expect(scaleAt(10)).toBe(scaleAt(20));
    expect(scaleAt(MAX_BUILD_SCALE)).toBeCloseTo(1 / 2, 9);
  });

  it('draws loose hair behind the body, on the head, and frees it with the rest', () => {
    const { rider, images, keys } = setup();
    rider.setLook({ ...DEFAULT_LOOK, hair: 'long' });
    rider.draw(seated, view);
    expect(images[0]?.key).toBe('ride:rider:hair');
    expect(shown(images).map(([key]) => key)).toEqual(['hair', ...DRAW_ORDER].map((n) => `ride:rider:${n}`));
    expect(images[0]?.position).toEqual(partImages(images).at(-1)?.position);
    expect(new Set(shown(images).map(([, depth]) => depth))).toEqual(new Set([RIDER_DEPTH.seated]));
    rider.draw({ kind: 'ragdoll', parts }, view);
    expect(images[0]?.depth).toBe(RIDER_DEPTH.ragdoll);
    rider.draw({ kind: 'standing', at: { x: 0, y: 0 } }, view);
    expect(images[0]?.visible).toBe(false);
    rider.destroy();
    expect(images.every((i) => i.destroyed)).toBe(true);
    expect(keys.size).toBe(0);
  });

  it('removes the loose hair texture when the look changes to one without it', () => {
    const { rider, keys } = setup();
    rider.setLook({ ...DEFAULT_LOOK, hair: 'long' });
    rider.draw(seated, view);
    expect(keys.has('ride:rider:hair')).toBe(true);
    rider.setLook({ ...DEFAULT_LOOK, hair: 'short' });
    expect(keys.size).toBe(0);
    rider.draw(seated, view);
    expect(keys.has('ride:rider:hair')).toBe(false);
    rider.destroy();
    expect(keys.size).toBe(0);
  });

  it('keeps exactly the textures of the current look, however often the look changes', () => {
    const { rider, keys } = setup();
    const expected = (loose: boolean): string[] =>
      [...DRAW_ORDER, 'legSingle', 'headSurprised', 'standing', ...(loose ? ['hair'] : [])]
        .map((n) => `ride:rider:${n}`)
        .sort();
    const hairs = ['long', 'short', 'ponytail', 'bald', 'long', 'ponytail', 'emo'];
    for (let round = 0; round < 3; round += 1) {
      hairs.forEach((hair, i) => {
        rider.setLook({ ...DEFAULT_LOOK, hair, top: i % 2 === 0 ? 'hoodie' : 'ski-jacket' });
        rider.draw(seated, view);
        expect([...keys].sort(), hair).toEqual(expected(hair === 'long' || hair === 'ponytail'));
      });
    }
  });

  it('bakes the art once and removes it on destroy', () => {
    const { rider, images, keys } = setup();
    rider.draw(seated, view);
    rider.draw(seated, view);
    expect(images).toHaveLength(DRAW_ORDER.length + 2);
    expect(keys.size).toBe(8);
    rider.destroy();
    expect(keys.size).toBe(0);
  });

  it('sets the part depths only when the figure kind changes', () => {
    const { rider, images } = setup();
    rider.draw(seated, view);
    const drawnParts = partImages(images);
    const calls = (): number[] => drawnParts.map((i) => i.depthCalls);
    rider.draw(seated, view);
    expect(calls()).toEqual(DRAW_ORDER.map(() => 1));
    rider.draw({ kind: 'ragdoll', parts }, view);
    rider.draw({ kind: 'ragdoll', parts }, view);
    expect(calls()).toEqual(DRAW_ORDER.map(() => 2));
  });

  it('bakes again for a new pixel ratio and destroys the old images', () => {
    const { rider, images, keys, screen } = setup();
    rider.draw(seated, view);
    const old = [...images];
    screen.zoom = 0.25;
    rider.draw(seated, view);
    const fresh = images.slice(old.length);
    expect(keys.size).toBe(8);
    expect(old.every((i) => i.destroyed)).toBe(true);
    expect(fresh).toHaveLength(old.length);
    expect(fresh.some((i) => i.destroyed)).toBe(false);
    expect(shown(fresh)).toEqual(DRAW_ORDER.map((n) => [`ride:rider:${n}`, RIDER_DEPTH.seated]));
  });

  it('hides every part until the next draw shows the figure again', () => {
    const { rider, images } = setup();
    rider.hide();
    expect(images).toHaveLength(0);
    rider.draw(seated, view);
    rider.hide();
    expect(images.every((i) => !i.visible)).toBe(true);
    rider.draw(seated, view);
    expect(partImages(images).every((i) => i.visible)).toBe(true);
  });

  it('parts the legs, grows the head and comes in front of the slide while the rider gets to their feet', () => {
    const { rider, images } = setup();
    rider.setLook({ ...DEFAULT_LOOK, hair: 'long' });
    rider.draw(seated, view);
    const of = (name: string): FakeImage | undefined => images.find((i) => i.key === `ride:rider:${name}`);
    const [hair, head, leg, spare] = [of('hair'), of('head'), of('leg'), of('legSingle')];
    const base = head?.scale ?? 0;
    expect(spare?.visible).toBe(false);
    expect(base).toBeLessThan(of('torso')?.scale ?? 0);

    rider.draw(landing, view);
    expect(leg?.key).toBe('ride:rider:legSingle');
    expect(spare?.visible).toBe(true);
    expect(spare?.rotation).toBe(-0.5);
    expect(images.findIndex((i) => i === spare)).toBeLessThan(images.findIndex((i) => i === leg));
    expect([head?.scale, hair?.scale]).toEqual([base * 1.2, base * 1.2]);
    expect([hair, spare, head, leg].map((i) => i?.depth)).toEqual(Array(4).fill(RIDER_DEPTH.standing));

    rider.draw(seated, view);
    expect(leg?.key).toBe('ride:rider:leg');
    expect(spare?.visible).toBe(false);
    expect([head?.scale, hair?.scale]).toEqual([base, base]);
    expect([hair, spare, head, leg].map((i) => i?.depth)).toEqual(Array(4).fill(RIDER_DEPTH.seated));
  });
});

describe('Rider in a cart', () => {
  const cart = { body: 0xb97a45, plank: 0xa06434, strap: 0x8a4a2c };
  const riding = cartDeckFigure(start, view.scale);
  const cartImage = (images: FakeImage[]): FakeImage | undefined =>
    images.filter((i) => i.key === 'ride:rider:cart' && !i.destroyed).at(-1);

  it('stands the cart on the rail, in front of the seated rider and behind a fallen one', () => {
    const { rider, images } = setup();
    rider.setCart(cart);
    rider.draw(riding, view);
    const image = cartImage(images);
    const [torso] = partImages(images).slice(2);
    expect(image?.visible).toBe(true);
    expect(image?.position).toEqual([start.x * 30, -start.y * 30]);
    expect(image?.rotation).toBe(-start.heading);
    expect(torso?.depth).toBe(RIDER_DEPTH.aboard);
    expect(DEPTH.trackFront).toBeLessThan(RIDER_DEPTH.aboard);
    expect(image?.depth).toBeGreaterThan(RIDER_DEPTH.aboard);
    expect(image?.depth).toBeLessThan(RIDER_DEPTH.ragdoll);

    // still over the cart, so a fall does not jump in front of it
    rider.draw({ ...riding, kind: 'ragdoll' } as Figure, view);
    expect(torso?.depth).toBe(RIDER_DEPTH.aboard);

    rider.draw({ ...riding, kind: 'ragdoll', inCart: false } as Figure, view);
    expect(torso?.depth).toBe(RIDER_DEPTH.ragdoll);

    rider.draw({ ...riding, inCart: false }, view);
    expect(torso?.depth).toBe(RIDER_DEPTH.standing);
  });

  it('bakes the cart once, however many frames are drawn', () => {
    const { rider, images } = setup();
    rider.setCart(cart);
    for (let i = 0; i < 5; i++) rider.draw(riding, view);
    expect(images.filter((i) => i.key === 'ride:rider:cart')).toHaveLength(1);
  });

  it('keeps the cart through a change of look and frees it with the rest', () => {
    const { rider, images, keys } = setup();
    rider.setCart(cart);
    rider.draw(riding, view);
    rider.setLook({ ...DEFAULT_LOOK, head: 'cap' });
    rider.draw(riding, view);
    expect(cartImage(images)?.visible).toBe(true);
    rider.hide();
    expect(cartImage(images)?.visible).toBe(false);
    rider.destroy();
    expect(cartImage(images)).toBeUndefined();
    expect(keys.size).toBe(0);
  });

  it('makes no cart for a world without one, and takes it away on the way back to one', () => {
    const { rider, images, keys } = setup();
    rider.draw(seated, view);
    expect(keys.has('ride:rider:cart')).toBe(false);
    rider.setCart(cart);
    rider.draw(riding, view);
    rider.setCart(undefined);
    rider.draw(seated, view);
    expect(cartImage(images)).toBeUndefined();
    expect(keys.has('ride:rider:cart')).toBe(false);
    expect(partImages(images).every((i) => i.depth === RIDER_DEPTH.seated)).toBe(true);
  });
});
