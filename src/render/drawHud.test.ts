import { describe, expect, it, vi } from 'vitest';
import type { Goal, Outcome } from '../core';
import type { Gfx } from './draw';
import { drawButtons, drawCard, drawGoalIcon } from './drawHud';
import { PALETTE, UI } from './theme';
import { faded } from './ui/face';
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
  const draw = (id: ButtonId, dimmed: boolean, pressed?: ButtonId): unknown[][] =>
    record((gfx) => {
      const button = { id, x: 0, y: 0, width: 64, height: 64 };
      drawButtons(gfx, [button], { isDimmed: () => dimmed, pressed, slide });
    });
  const styles = (id: ButtonId, dimmed: boolean, pressed?: ButtonId): unknown[][] =>
    draw(id, dimmed, pressed).filter(([name]) => name === 'fillStyle' || name === 'lineStyle');
  const fills = (id: ButtonId, dimmed = false, pressed?: ButtonId): unknown[] =>
    styles(id, dimmed, pressed)
      .filter(([name]) => name === 'fillStyle')
      .map((call) => call[1]);
  const GLOSS = 0.55;
  const slide = 0x2f7fe0;

  it.each(IDS)('draws an active %s button with a lip, a face and a gloss, nothing else translucent', (id) => {
    const alphas = styles(id, false).map((call) => call.at(-1));
    expect(alphas.filter((alpha) => alpha !== 1)).toEqual([GLOSS]);
  });

  it.each(IDS)(
    'fades a disabled %s button into the bar, so no part of it is see-through but the gloss and icon',
    (id) => {
      const calls = styles(id, true);
      const translucent = calls.filter((call) => call.at(-1) !== 1).map((call) => call.at(-1));
      expect(translucent.every((alpha) => alpha === GLOSS * UI.disabledStrength || alpha === UI.disabledStrength)).toBe(
        true,
      );
      expect(calls.slice(0, 4).map((call) => call.at(-1))).toEqual([1, 1, 1, 1]);
      expect(styles(id, true)[0]?.[1]).not.toBe(styles(id, false)[0]?.[1]);
    },
  );

  it('fades the face of a disabled button to a blend with the bar', () => {
    expect(fills('ride', true)).toContain(faded(PALETTE.go));
    expect(fills('ride', true)).not.toContain(PALETTE.go);
    expect(faded(PALETTE.go)).not.toBe(PALETTE.go);
  });

  it('fades the icon of a disabled button as well', () => {
    const alphas = (dimmed: boolean): unknown[] =>
      draw('undo', dimmed)
        .filter(([name]) => name === 'lineStyle')
        .slice(2)
        .map((call) => call.at(-1));
    expect(new Set(alphas(false))).toEqual(new Set([1]));
    expect(new Set(alphas(true))).toEqual(new Set([UI.disabledStrength]));
  });

  it('paints the pressed button with its own colour and no gloss', () => {
    expect(fills('undo', false, 'undo')).toContain(PALETTE.pressed);
    expect(fills('undo', false, 'undo')).not.toContain(PALETTE.undo);
    expect(styles('undo', false, 'undo').filter((call) => call.at(-1) === GLOSS)).toEqual([]);
    expect(fills('undo', false, 'ride')).toContain(PALETTE.undo);
    expect(fills('undo', false, 'ride')).not.toContain(PALETTE.pressed);
  });

  it('keeps the skin colour for the rider, not for pressed buttons', () => {
    expect(PALETTE.pressed).not.toBe(PALETTE.head);
    expect(IDS.flatMap((id) => fills(id, false, id))).not.toContain(PALETTE.head);
  });

  it('fills only Ride with the accent colour', () => {
    expect(IDS.filter((id) => fills(id).includes(PALETTE.go))).toEqual(['ride']);
  });

  it('fills only Clear with the delete colour, never the failure red', () => {
    expect(IDS.filter((id) => fills(id).includes(PALETTE.danger))).toEqual(['clear']);
    expect(PALETTE.danger).not.toBe(PALETTE.fail);
  });

  it('fills only Undo with the undo colour', () => {
    expect(IDS.filter((id) => fills(id).includes(PALETTE.undo))).toEqual(['undo']);
  });

  it('draws the Ride icon in navy on the accent colour, not white', () => {
    const calls = draw('ride', false);
    const triangle = calls.findIndex(([name]) => name === 'fillPoints');
    expect(calls[triangle - 1]).toEqual(['fillStyle', PALETTE.goIcon, 1]);
  });

  it('draws the Clear icon as a full navy bin with cut-out slats', () => {
    const lines = draw('clear', false).filter(([name]) => name === 'lineStyle');
    expect(lines.map((call) => call[2])).toEqual(expect.arrayContaining([PALETTE.ink, PALETTE.danger]));
    const calls = draw('clear', false);
    const bin = calls.findIndex(([name]) => name === 'fillPoints');
    expect(calls[bin - 1]).toEqual(['fillStyle', PALETTE.ink, 1]);
  });

  it('draws the result buttons without an icon', () => {
    for (const id of ['build', 'levels', 'next'] as const) {
      const names = draw(id, false).map(([name]) => name);
      expect(names).not.toContain('strokePoints');
      expect(names).not.toContain('fillPoints');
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

describe('piece icons', () => {
  const strokes = (kind: ButtonId, slide: number, dimmed = false): unknown[] =>
    record((gfx) => {
      drawButtons(gfx, [{ id: kind, x: 0, y: 0, width: 64, height: 64 }], {
        isDimmed: () => dimmed,
        pressed: undefined,
        slide,
      });
    })
      .filter(([name]) => name === 'lineStyle')
      .map((call) => call[2]);

  it('draws a piece in the slide colour of the world', () => {
    expect(strokes('curve-down', 0x2f7fe0)).toContain(0x2f7fe0);
    expect(strokes('curve-down', 0xe0392f)).toContain(0xe0392f);
    expect(strokes('curve-down', 0xe0392f)).not.toContain(0x2f7fe0);
    expect(strokes('curve-down', 0xe0392f)).not.toContain(PALETTE.track);
  });

  it('blends a disabled piece into the bar instead of drawing it see-through', () => {
    expect(strokes('bump', 0x2f7fe0, true)).toContain(faded(0x2f7fe0));
    expect(strokes('bump', 0x2f7fe0, true)).not.toContain(0x2f7fe0);
  });
});

describe('goal icons', () => {
  const calls = (type: Goal['type']): unknown[][] =>
    record((gfx) => {
      const goals = {
        finish: { type: 'finish' },
        minHops: { type: 'minHops', value: 2 },
        minTopSpeed: { type: 'minTopSpeed', value: 8 },
        landOnFeet: { type: 'landOnFeet' },
        maxTime: { type: 'maxTime', value: 5 },
        minScore: { type: 'minScore', value: 400 },
      } satisfies Record<Goal['type'], Goal>;
      drawGoalIcon(gfx, goals[type], { x: 12, y: 24 });
    });
  const TYPES: readonly Goal['type'][] = ['finish', 'minHops', 'minTopSpeed', 'landOnFeet', 'maxTime', 'minScore'];

  it('draws a different icon for every goal type', () => {
    expect(new Set(TYPES.map((type) => JSON.stringify(calls(type)))).size).toBe(TYPES.length);
  });

  it('draws every goal icon in navy ink', () => {
    for (const type of TYPES) {
      const colours = calls(type)
        .filter(([name]) => name === 'lineStyle' || name === 'fillStyle')
        .map(([name, ...args]) => (name === 'lineStyle' ? args[1] : args[0]));
      expect(new Set(colours)).toEqual(new Set([PALETTE.ink]));
    }
  });

  it('draws the score goal as an outline, so it is not mistaken for an earned star', () => {
    expect(calls('minScore').filter(([name]) => name === 'fillPoints')).toEqual([]);
    expect(calls('minScore').some(([name]) => name === 'strokePoints')).toBe(true);
  });
});
