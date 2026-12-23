import { describe, expect, it, vi } from 'vitest';
import type { Gfx } from './draw';
import { drawLayer } from './drawMenu';
import { recordCalls } from './testFixtures';
import { PALETTE } from './theme';
import type { IconSpec, ItemLook, MenuLayer } from './ui/types';

vi.mock('phaser', () => ({ Math: { Vector2: Object } }));

const screen = { width: 844, height: 390 };

const draw = (layer: MenuLayer, pressedId?: string): unknown[][] =>
  recordCalls((gfx: Gfx) => {
    drawLayer(gfx, layer, screen, pressedId);
  });

const fills = (look: ItemLook, pressed: boolean): unknown[] => {
  const layer: MenuLayer = {
    items: [
      { id: 'a', rect: { x: 0, y: 0, width: 200, height: 64 }, look, event: { type: 'play' }, texts: [], icons: [] },
    ],
    texts: [],
    icons: [],
  };
  return draw(layer, pressed ? 'a' : undefined)
    .filter(([name]) => name === 'fillStyle')
    .map((call) => call[1]);
};

const iconCalls = (icon: IconSpec): unknown[][] => draw({ items: [], texts: [], icons: [icon] });

describe('menu icons', () => {
  it('draws a chevron as two strokes', () => {
    expect(iconCalls({ kind: 'chevron', at: { x: 0, y: 0 } }).map(([name]) => name)).toEqual([
      'lineStyle',
      'lineBetween',
      'lineBetween',
    ]);
  });

  it('draws a switch with the knob on the side of its state', () => {
    const knob = (on: boolean): unknown =>
      iconCalls({ kind: 'switch', on, at: { x: 100, y: 50 } }).find(([name]) => name === 'fillCircle')?.[1];
    expect(knob(true)).toBe(100 + 14);
    expect(knob(false)).toBe(100 - 14);
  });
});

describe('menu item look', () => {
  it('draws an available item on the surface colour', () => {
    expect(fills('button', false)).toContain(PALETTE.surface);
    expect(fills('button', false)).not.toContain(PALETTE.pressed);
  });

  it('paints a pressed item with the pressed colour, not the rider skin', () => {
    expect(fills('card', true)).toContain(PALETTE.pressed);
    expect(fills('card', true)).not.toContain(PALETTE.head);
  });

  it('fills the selected card with the accent colour', () => {
    expect(fills('selected', false)).toContain(PALETTE.go);
  });

  it('draws a row flat on the strip colour, without a lip', () => {
    expect(fills('row', false)).toEqual([PALETTE.strip]);
  });

  it.each(['locked', 'soon'] as const)('draws a %s item flat on the strip colour with no lip', (look) => {
    expect(fills(look, false)).toEqual([PALETTE.strip]);
  });
});
