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
    drawCard(gfx, screen, card, { outcome, stars: 0, goals: [false, false, false] }, { x: 100, y: 50 });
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
    'levels',
    'next',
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
    expect(styles('undo', false, 'ride')[0]).toEqual(['fillStyle', PALETTE.undo, 1]);
  });

  it('fills only Ride with the accent colour', () => {
    expect(IDS.filter((id) => styles(id, false)[0]?.[1] === PALETTE.go)).toEqual(['ride']);
  });

  it('fills only Clear with the delete colour, never the failure red', () => {
    expect(IDS.filter((id) => styles(id, false)[0]?.[1] === PALETTE.danger)).toEqual(['clear']);
    expect(PALETTE.danger).not.toBe(PALETTE.fail);
  });

  it('fills only Undo with the undo colour', () => {
    expect(IDS.filter((id) => styles(id, false)[0]?.[1] === PALETTE.undo)).toEqual(['undo']);
  });

  it('draws the result buttons without an icon', () => {
    for (const id of ['build', 'levels', 'next'] as const) {
      const names = record((gfx) => {
        drawButtons(gfx, [{ id, x: 0, y: 0, width: 64, height: 64 }], { isDimmed: () => false, pressed: undefined });
      }).map(([name]) => name);
      expect(names).toEqual(['fillStyle', 'fillRoundedRect', 'lineStyle', 'strokeRoundedRect']);
    }
  });
});

describe('result card marks', () => {
  const marks = (stars: number, goals: readonly boolean[]): { filled: number; ringed: number } => {
    const calls = record((gfx) => {
      const card = cardLayout(screen, { top: 0, right: 0, bottom: 0, left: 0 });
      drawCard(gfx, screen, card, { outcome: 'flew-off', stars, goals }, { x: 100, y: 50 });
    });
    return {
      filled: calls.filter(([name, colour]) => (name === 'fillCircle' && colour !== undefined) || false).length,
      ringed: calls.filter(([name]) => name === 'strokeCircle').length,
    };
  };

  it('fills the circle of a met goal and leaves an empty ring for an unmet one, never a cross', () => {
    expect(marks(2, [true, true, false])).toEqual({ filled: 2, ringed: 1 });
    expect(marks(0, [false, false, false])).toEqual({ filled: 0, ringed: 3 });
  });

  it('lights one star per earned star', () => {
    const lit = (stars: number): number =>
      record((gfx) => {
        const card = cardLayout(screen, { top: 0, right: 0, bottom: 0, left: 0 });
        drawCard(gfx, screen, card, { outcome: 'flew-off', stars, goals: [] }, { x: 100, y: 50 });
      }).filter((call) => call[0] === 'fillStyle' && call[1] === PALETTE.star).length;
    expect([0, 1, 3].map(lit)).toEqual([0, 1, 3]);
  });
});
