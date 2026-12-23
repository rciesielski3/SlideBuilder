import { describe, expect, it, vi } from 'vitest';
import { drawConfirm } from '../drawHud';
import { recordCalls } from '../testFixtures';
import { PALETTE, UI } from '../theme';
import { confirmLayout } from '../utils/layout';
import { drawDialog } from './dialog';

vi.mock('phaser', () => ({ Math: { Vector2: Object } }));

const screen = { width: 844, height: 390 };

describe('dialog template', () => {
  it('dims the whole screen first and then stands a white window in front', () => {
    const calls = recordCalls((gfx) => {
      drawDialog(gfx, screen, { x: 100, y: 50, width: 456, height: 176 });
    });
    expect(calls.slice(0, 2)).toEqual([
      ['fillStyle', PALETTE.ink, UI.dim],
      ['fillRect', 0, 0, 844, 390],
    ]);
    const face = calls.findIndex((call) => call[0] === 'fillStyle' && call[1] === PALETTE.surface && call[2] === 1);
    expect(face).toBeGreaterThan(1);
    const window = calls.slice(face).find((call) => call[0] === 'fillRoundedRect');
    expect(window?.slice(1, 5)).toEqual([100, 50, 456, 176]);
  });

  it('draws the clear confirmation through the same window', () => {
    const layout = confirmLayout(screen, { top: 0, right: 0, bottom: 0, left: 0 });
    const viaConfirm = recordCalls((gfx) => {
      drawConfirm(gfx, screen, layout);
    });
    const direct = recordCalls((gfx) => {
      drawDialog(gfx, screen, layout.card);
    });
    expect(viaConfirm).toEqual(direct);
  });
});
