import { describe, expect, it, vi } from 'vitest';
import type { Goal, Outcome } from '../core';
import { drawButtons, drawCard, drawGoalIcon } from './drawHud';
import { recordCalls } from './testFixtures';
import { PALETTE, UI } from './theme';
import { faded } from './ui/face';
import { darken } from './utils/colour';
import type { ButtonId } from './utils/flow';
import { cardLayout } from './utils/layout';

vi.mock('phaser', () => ({
  Math: {
    Vector2: class {
      constructor(
        readonly x: number,
        readonly y: number,
      ) {}
    },
  },
}));

const screen = { width: 844, height: 390 };

const record = recordCalls;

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

  it.each(IDS)('draws a disabled %s button without any see-through part but the gloss', (id) => {
    const alphas = styles(id, true).map((call) => call.at(-1));
    expect(alphas.filter((alpha) => alpha !== 1)).toEqual([GLOSS * UI.disabledStrength]);
    expect(styles(id, true)[0]?.[1]).not.toBe(styles(id, false)[0]?.[1]);
  });

  it('fades the face of a disabled button to a blend with the bar', () => {
    expect(fills('ride', true)).toContain(faded(PALETTE.go));
    expect(fills('ride', true)).not.toContain(PALETTE.go);
    expect(faded(PALETTE.go)).not.toBe(PALETTE.go);
  });

  it('blends the icon of a disabled button into the bar as well, slats included', () => {
    const colours = (id: ButtonId, dimmed: boolean): unknown[] =>
      draw(id, dimmed)
        .filter(([name]) => name === 'lineStyle')
        .slice(2)
        .map((call) => call[2]);
    expect(new Set(colours('undo', false))).toEqual(new Set([PALETTE.ink]));
    expect(new Set(colours('undo', true))).toEqual(new Set([faded(PALETTE.ink)]));
    expect(new Set(colours('clear', true))).toEqual(new Set([faded(PALETTE.ink), faded(PALETTE.danger)]));
  });

  const OWN_FILL: Partial<Record<ButtonId, number>> = {
    ride: PALETTE.go,
    clear: PALETTE.danger,
    undo: PALETTE.undo,
    confirm: PALETTE.danger,
    cancel: PALETTE.go,
  };

  it.each(IDS)('paints the pressed %s button in its own colour darkened by 12 percent, with no gloss', (id) => {
    const own = OWN_FILL[id] ?? PALETTE.surface;
    expect(fills(id, false, id)).toContain(darken(own, 0.12));
    expect(fills(id, false, id)).not.toContain(own);
    expect(styles(id, false, id).filter((call) => call.at(-1) === GLOSS)).toEqual([]);
    expect(fills(id, false, id === 'ride' ? 'clear' : 'ride')).toContain(own);
  });

  it.each(IDS)('pushes the pressed %s face down by 4 dp over its lip and draws no lip', (id) => {
    const faces = (pressed?: ButtonId): unknown[][] =>
      draw(id, false, pressed).filter(([name]) => name === 'fillRoundedRect');
    const [lip, face] = faces();
    expect(lip?.[2]).toBe(UI.lip);
    expect(face?.[2]).toBe(0);
    expect(faces(id).map((call) => call[2])).toEqual([UI.press.shift]);
    expect(UI.press.shift).toBe(4);
  });

  it('moves the icon of a pressed button 4 dp down with its face', () => {
    const firstY = (pressed?: ButtonId): number => {
      const points = draw('undo', false, pressed).find(([n]) => n === 'strokePoints')?.[1] as { y: number }[];
      return points[0]?.y ?? Number.NaN;
    };
    expect(firstY('undo') - firstY()).toBe(4);
    expect(firstY('ride')).toBe(firstY());
  });

  it('leaves the touch rect of a pressed button untouched', () => {
    const button = Object.freeze({ id: 'ride' as const, x: 10, y: 20, width: 64, height: 64 });
    record((gfx) => {
      drawButtons(gfx, [button], { isDimmed: () => false, pressed: 'ride', slide });
    });
    expect(button).toEqual({ id: 'ride', x: 10, y: 20, width: 64, height: 64 });
  });

  it.each([
    ['active', false, undefined, PALETTE.danger],
    ['pressed', false, 'clear' as const, darken(PALETTE.danger, 0.12)],
    ['disabled', true, undefined, PALETTE.danger],
  ])('cuts the slats of the bin out in the current face colour when %s', (_state, dimmed, pressed, face) => {
    const slats = draw('clear', dimmed, pressed)
      .filter(([name]) => name === 'lineStyle')
      .slice(-2)
      .map((call) => call[2]);
    const expected = dimmed ? faded(face) : face;
    expect(slats).toEqual([expected, expected]);
  });

  it('fills Ride and the safe Keep it with the accent colour', () => {
    expect(IDS.filter((id) => fills(id).includes(PALETTE.go))).toEqual(['cancel', 'ride']);
  });

  it('fills Clear and the deleting dialog button with the delete colour, never the failure red', () => {
    expect(IDS.filter((id) => fills(id).includes(PALETTE.danger))).toEqual(['clear', 'confirm']);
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
