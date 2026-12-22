import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../core';
import type { Gfx } from './draw';
import { drawButtons, drawCard } from './drawHud';
import { PALETTE } from './theme';
import type { ButtonId } from './utils/flow';
import { cardLayout } from './utils/layout';

vi.mock('phaser', () => ({ Math: { Vector2: Object } }));

const screen = { width: 844, height: 390 };

const record = (draw: (gfx: Gfx) => void): unknown[][] => {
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
  draw(gfx as Gfx);
  return calls;
};

const cardCalls = (outcome: Outcome): unknown[][] =>
  record((gfx) => {
    const card = cardLayout(screen, { top: 0, right: 0, bottom: 0, left: 0 });
    drawCard(gfx, screen, card, outcome, { x: 100, y: 50 });
  });

const uses = (outcome: Outcome, colour: number): boolean => cardCalls(outcome).some((call) => call.includes(colour));

const OUTCOMES: readonly Outcome[] = ['finished', 'flew-off', 'stalled', 'timeout'];

describe('outcome icon', () => {
  it('gives the reward star to a finished ride only', () => {
    expect(OUTCOMES.filter((outcome) => uses(outcome, PALETTE.star))).toEqual(['finished']);
  });

  it('marks a fly-off as a failure', () => {
    expect(OUTCOMES.filter((outcome) => uses(outcome, PALETTE.fail))).toEqual(['flew-off']);
  });

  it('draws a different icon for every outcome', () => {
    expect(new Set(OUTCOMES.map((outcome) => JSON.stringify(cardCalls(outcome)))).size).toBe(OUTCOMES.length);
  });
});

describe('button look', () => {
  const IDS: readonly ButtonId[] = [
    'straight',
    'curve-down',
    'curve-up',
    'bump',
    'undo',
    'clear',
    'confirm',
    'cancel',
    'ride',
    'build',
    'replay',
  ];
  const styles = (id: ButtonId, dimmed: boolean, pressed?: ButtonId): unknown[][] =>
    record((gfx) => {
      const button = { id, x: 0, y: 0, width: 64, height: 64 };
      drawButtons(gfx, [button], { isDimmed: () => dimmed, pressed });
    }).filter(([name]) => name === 'fillStyle' || name === 'lineStyle');

  it.each(IDS)('fades all of a disabled %s button, icon included', (id) => {
    expect(new Set(styles(id, false).map((call) => call.at(-1)))).toEqual(new Set([1]));
    expect(new Set(styles(id, true).map((call) => call.at(-1)))).toEqual(new Set([0.3]));
  });

  it('highlights only the pressed button', () => {
    expect(styles('undo', false, 'undo')[0]).toEqual(['fillStyle', PALETTE.head, 1]);
    expect(styles('undo', false, 'ride')[0]).toEqual(['fillStyle', PALETTE.surface, 1]);
  });

  it('fills only Ride with the accent colour', () => {
    expect(IDS.filter((id) => styles(id, false)[0]?.[1] === PALETTE.go)).toEqual(['ride']);
  });

  it('fills only Clear with the muted colour, never the failure red', () => {
    expect(IDS.filter((id) => styles(id, false)[0]?.[1] === PALETTE.muted)).toEqual(['clear']);
    expect(PALETTE.muted).not.toBe(PALETTE.fail);
  });

  it('draws undo as a straight arrow, not as the replay loop', () => {
    const shapes = (id: ButtonId): unknown[] =>
      record((gfx) => {
        drawButtons(gfx, [{ id, x: 0, y: 0, width: 64, height: 64 }], { isDimmed: () => false, pressed: undefined });
      }).map(([name]) => name);
    expect(shapes('replay')).toContain('arc');
    expect(shapes('undo')).not.toContain('arc');
  });
});
