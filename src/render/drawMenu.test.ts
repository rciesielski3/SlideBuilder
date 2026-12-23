import { describe, expect, it, vi } from 'vitest';
import type { Gfx } from './draw';
import { drawLayer } from './drawMenu';
import { recordCalls } from './testFixtures';
import { PALETTE, UI } from './theme';
import { darken } from './utils/colour';
import type { IconSpec, ItemLook, MenuItem, MenuLayer } from './ui/types';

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
    expect(fills('button', false)).not.toContain(darken(PALETTE.surface, 0.12));
  });

  it.each([
    ['card', PALETTE.surface],
    ['selected', PALETTE.go],
  ] as const)('paints a pressed %s item in its own colour darkened by 12 percent', (look, own) => {
    expect(fills(look, true)).toContain(darken(own, 0.12));
    expect(fills(look, true)).not.toContain(own);
  });

  it('pushes a pressed item and its icons 4 dp down and keeps its touch rect', () => {
    const item: MenuItem = {
      id: 'a',
      rect: { x: 0, y: 0, width: 200, height: 64 },
      look: 'button',
      event: { type: 'play' },
      texts: [],
      icons: [{ kind: 'chevron', at: { x: 50, y: 30 } }],
    };
    const layer: MenuLayer = { items: [item], texts: [], icons: [] };
    const chevronY = (pressedId?: string): unknown =>
      draw(layer, pressedId).find(([name]) => name === 'lineBetween')?.[2];
    expect(Number(chevronY('a')) - Number(chevronY())).toBe(UI.press.shift);
    expect(item.rect).toEqual({ x: 0, y: 0, width: 200, height: 64 });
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
