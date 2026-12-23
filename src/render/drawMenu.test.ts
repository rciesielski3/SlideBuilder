import { describe, expect, it, vi } from 'vitest';
import type { Gfx } from './draw';
import { drawLayer } from './drawMenu';
import { PALETTE } from './theme';
import type { ItemLook, MenuLayer } from './utils/menuView';

vi.mock('phaser', () => ({ Math: { Vector2: Object } }));

const screen = { width: 844, height: 390 };

const fills = (look: ItemLook, pressed: boolean): unknown[] => {
  const calls: unknown[][] = [];
  const gfx: object = new Proxy(
    {},
    {
      get:
        (_target, name) =>
        (...args: unknown[]): object => {
          calls.push([name, ...args]);
          return gfx;
        },
    },
  );
  const layer: MenuLayer = {
    items: [
      { id: 'a', rect: { x: 0, y: 0, width: 200, height: 64 }, look, event: { type: 'play' }, texts: [], icons: [] },
    ],
    texts: [],
    icons: [],
  };
  drawLayer(gfx as Gfx, layer, screen, pressed ? 'a' : undefined);
  return calls.filter(([name]) => name === 'fillStyle').map((call) => call[1]);
};

describe('menu item look', () => {
  it('draws an available item on the surface colour', () => {
    expect(fills('button', false)).toContain(PALETTE.surface);
    expect(fills('button', false)).not.toContain(PALETTE.pressed);
  });

  it('paints a pressed item with the pressed colour, not the rider skin', () => {
    expect(fills('card', true)).toContain(PALETTE.pressed);
    expect(fills('card', true)).not.toContain(PALETTE.head);
  });

  it.each(['locked', 'soon'] as const)('draws a %s item flat on the strip colour with no lip', (look) => {
    expect(fills(look, false)).toEqual([PALETTE.strip]);
  });
});
