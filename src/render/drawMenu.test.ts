import { describe, expect, it, vi } from 'vitest';
import type { Gfx } from './draw';
import { drawLayer, drawOverlay } from './drawMenu';
import { recordCalls } from './testFixtures';
import { PALETTE, UI } from './theme';
import { darken } from './utils/colour';
import type { IconSpec, ItemLook, MenuItem, MenuLayer } from './ui/types';

vi.mock('phaser', () => ({ Math: { Vector2: Object } }));

const draw = (layer: MenuLayer, pressedId?: string): unknown[][] =>
  recordCalls((gfx: Gfx) => {
    drawLayer(gfx, layer, { width: 844, height: 390 }, pressedId);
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

describe('round items', () => {
  const rect = { x: 100, y: 10, width: 48, height: 48 };
  const circles = (look: ItemLook, pressed: boolean): unknown[][] =>
    draw(
      { items: [{ id: 'a', rect, look, event: { type: 'play' }, texts: [], icons: [] }], texts: [], icons: [] },
      pressed ? 'a' : undefined,
    ).filter(([name]) => name === 'fillCircle' || name === 'strokeCircle');

  it('draws a circle of 44 dp in the middle of the touch area, in the light blue of the page arrows with the outline of a tab', () => {
    expect(circles('round', false)).toEqual([
      ['fillCircle', 124, 34, 22],
      ['strokeCircle', 124, 34, 22],
    ]);
    expect(fills('round', false)).toEqual([PALETTE.strip]);
  });

  it('sinks and darkens when pressed, like a tab', () => {
    expect(circles('round', true)[0]).toEqual(['fillCircle', 124, 34 + UI.press.shift, 22]);
    expect(fills('round', true)).toEqual([darken(PALETTE.strip, UI.press.shade)]);
  });
});

describe('gift icon', () => {
  const gift: IconSpec = { kind: 'gift', at: { x: 80, y: 20 }, size: 16 };

  it('is painted in palette colours with an ink outline and none of the greys of a muted card', () => {
    const used = new Set(
      iconCalls(gift)
        .filter(([name]) => name === 'fillStyle')
        .map((call) => call[1]),
    );
    expect(used.has(PALETTE.tower)).toBe(true);
    expect(used.has(PALETTE.star)).toBe(true);
    for (const grey of [PALETTE.lockedLevel, PALETTE.lockedLine, PALETTE.lockedBar, PALETTE.muted]) {
      expect(used.has(grey)).toBe(false);
    }
    expect(iconCalls(gift).some(([name, , colour]) => name === 'lineStyle' && colour === PALETTE.ink)).toBe(true);
  });

  it('is painted the same on a locked card as on an open one', () => {
    const overlay = (look: ItemLook): unknown[][] =>
      recordCalls((gfx: Gfx) => {
        drawOverlay(
          gfx,
          {
            items: [{ id: 'c', rect: { x: 0, y: 0, width: 96, height: 85 }, look, texts: [], icons: [gift] }],
            texts: [],
            icons: [],
          },
          undefined,
        );
      });
    expect(overlay('locked')).toEqual(overlay('card'));
    expect(overlay('locked').length).toBeGreaterThan(0);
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

  it('draws a locked level card flat in blue-grey with no lip', () => {
    expect(fills('locked', false)).toEqual([PALETTE.lockedLevel]);
  });

  it('draws the coming soon card in the grey of the locked world cards', () => {
    expect(fills('soon', false)).toEqual([PALETTE.lockedWorld]);
  });

  it('draws a locked world card with a preview in its own lighter grey', () => {
    const layer: MenuLayer = {
      items: [
        {
          id: 'w',
          rect: { x: 0, y: 0, width: 200, height: 200 },
          look: 'locked',
          preview: { rect: { x: 10, y: 10, width: 180, height: 120 }, theme: 'any', muted: true, rider: false },
          texts: [],
          icons: [],
        },
      ],
      texts: [],
      icons: [],
    };
    expect(draw(layer).find(([name]) => name === 'fillStyle')?.[1]).toBe(PALETTE.lockedWorld);
  });

  it('lays a flat card as low as the lip of a raised one, so the rows keep one baseline', () => {
    const rect = { x: 0, y: 0, width: 100, height: 80 };
    const layer: MenuLayer = { items: [{ id: 'l', rect, look: 'locked', texts: [], icons: [] }], texts: [], icons: [] };
    expect(
      draw(layer)
        .find(([name]) => name === 'fillRoundedRect')
        ?.slice(1, 5),
    ).toEqual([0, 0, 100, 80 + UI.lip]);
  });

  it('dashes the outline of a coming soon card and draws a locked one solid', () => {
    const layer = (look: ItemLook): MenuLayer => ({
      items: [{ id: 'c', rect: { x: 0, y: 0, width: 200, height: 200 }, look, texts: [], icons: [] }],
      texts: [],
      icons: [],
    });
    const strokes = (look: ItemLook): string[] =>
      draw(layer(look))
        .map(([name]) => String(name))
        .filter((name) => name.startsWith('stroke'));
    expect(strokes('locked')).toEqual(['strokeRoundedRect']);
    expect(strokes('soon').length).toBeGreaterThan(10);
    expect(new Set(strokes('soon'))).toEqual(new Set(['strokePoints']));
  });

  it('draws a filled star in gold with an ink outline over its shade, an empty one white with a grey-blue line', () => {
    const star = (filled: boolean): unknown[][] =>
      iconCalls({ kind: 'star', filled, radius: 13, at: { x: 0, y: 0 } }).filter(
        ([name]) => name === 'fillStyle' || name === 'lineStyle',
      );
    expect(star(true)).toEqual([
      ['fillStyle', PALETTE.starShade, 1],
      ['lineStyle', 2, PALETTE.ink, 1],
      ['fillStyle', PALETTE.star, 1],
      ['lineStyle', 2, PALETTE.ink, 1],
    ]);
    expect(star(false)).toEqual([
      ['fillStyle', PALETTE.surface, 1],
      ['lineStyle', 2, PALETTE.lockedLine, 1],
    ]);
  });

  it('draws a pill white with a thin ink outline and fully rounded ends', () => {
    const rect = { x: 0, y: 0, width: 110, height: 40 };
    const layer: MenuLayer = { items: [{ id: 'p', rect, look: 'pill', texts: [], icons: [] }], texts: [], icons: [] };
    const calls = draw(layer);
    expect(calls).toContainEqual(['fillRoundedRect', 0, 0, 110, 40, 20]);
    expect(calls).toContainEqual(['lineStyle', 2, PALETTE.ink, 1]);
  });

  it('washes the backdrop of a layer that asks for it', () => {
    const calls = draw({ items: [], texts: [], icons: [], wash: true });
    expect(calls[0]).toEqual(['fillStyle', PALETTE.strip, 0.35]);
    expect(calls[1]).toEqual(['fillRect', 0, 0, 844, 390]);
  });
});

describe('settings looks', () => {
  it('draws a danger button in red', () => {
    expect(fills('danger', false)).toContain(PALETTE.danger);
  });

  it('draws the chosen segment navy and the others white, flat and darker while pressed', () => {
    expect(fills('chosen', false)).toEqual([PALETTE.ink]);
    expect(fills('segment', false)).toEqual([PALETTE.surface]);
    expect(fills('segment', true)).toEqual([darken(PALETTE.surface, 0.12)]);
  });

  it('dims the screen under a dialog before its buttons', () => {
    const calls = draw({ items: [], texts: [], icons: [], dialog: { x: 10, y: 10, width: 200, height: 100 } });
    expect(calls.slice(0, 2)).toEqual([
      ['fillStyle', PALETTE.ink, UI.dim],
      ['fillRect', 0, 0, 844, 390],
    ]);
  });

  it('draws a gear with eight teeth and a green check', () => {
    expect(iconCalls({ kind: 'gear', at: { x: 0, y: 0 } }).filter(([name]) => name === 'fillPoints')).toHaveLength(8);
    expect(iconCalls({ kind: 'check', at: { x: 0, y: 0 } })[0]).toEqual(['lineStyle', 5, PALETTE.check, 1]);
  });

  it('draws a key as a gold ring and shaft over an ink outline', () => {
    const calls = iconCalls({ kind: 'key', at: { x: 50, y: 50 } });
    const colours = calls.filter(([name]) => name === 'lineStyle').map((call) => call[2]);
    expect(colours).toEqual([PALETTE.ink, PALETTE.star]);
    expect(calls.filter(([name]) => name === 'strokeCircle')).toHaveLength(2);
  });

  it('draws a disc item as a yellow circle with an ink rim, centred in its rect', () => {
    const rect = { x: 10, y: 20, width: 100, height: 100 };
    const calls = draw({ items: [{ id: 'd', rect, look: 'disc', texts: [], icons: [] }], texts: [], icons: [] });
    expect(calls).toContainEqual(['fillCircle', 60, 70, 50]);
    expect(calls).toContainEqual(['strokeCircle', 60, 70, 50]);
    expect(calls.find(([name]) => name === 'fillStyle')?.[1]).toBe(PALETTE.goalEarned);
  });
});

describe('world map pager icons', () => {
  const at = { x: 40, y: 20 };

  it.each([
    { current: true, radius: 8, fill: PALETTE.star },
    { current: false, radius: 6, fill: PALETTE.surface },
  ])('draws a page dot, current $current, outlined in ink', ({ current, radius, fill }) => {
    expect(iconCalls({ kind: 'pageDot', at, current })).toEqual([
      ['fillStyle', fill, 1],
      ['fillCircle', 40, 20, radius],
      ['lineStyle', 2.5, PALETTE.ink, 1],
      ['strokeCircle', 40, 20, radius],
    ]);
  });

  it('draws the forward arrow as the mirror image of the back arrow', () => {
    const xs = (kind: 'back' | 'forward'): number[] =>
      iconCalls({ kind, at })
        .filter(([name]) => name === 'fillCircle')
        .map((call) => Number(call[1]) - at.x);
    expect(xs('back')).toHaveLength(3);
    expect(xs('forward')).toEqual(xs('back').map((x) => -x));
  });
});
