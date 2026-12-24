import { describe, expect, it, vi } from 'vitest';
import { createHudTexts } from './hudTexts';
import type { Hud, GoalView, Result } from './utils/hud';
import { cardLayout, goalPills, hudLayout, type GoalPill } from './utils/layout';

vi.mock('phaser', () => ({}));

interface FakeText {
  text: string;
  x: number;
  y: number;
}

const SCREEN = { width: 844, height: 390 };
const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const setup = (): { texts: FakeText[]; hudTexts: ReturnType<typeof createHudTexts> } => {
  const texts: FakeText[] = [];
  const add = {
    text: (): object => {
      const self: FakeText & Record<string, unknown> = { text: '', x: 0, y: 0, width: 10 };
      const chain = new Proxy(self, {
        get: (t, prop: string): unknown => {
          if (prop === 'setPosition')
            return (x: number, y: number): object => {
              t.x = x;
              t.y = y;
              return chain;
            };
          if (prop === 'setText')
            return (text: string): object => {
              t.text = text;
              return chain;
            };
          return prop in t ? t[prop] : (): object => chain;
        },
      });
      texts.push(self);
      return chain;
    },
  };
  return { texts, hudTexts: createHudTexts(add as never) };
};

const goal = (chip: string, type = 'minHeight'): GoalView =>
  ({ goal: { type }, chip, sentence: '', met: false, earned: false }) as unknown as GoalView;

const CHIPS = ['12', '3', ''];
const result = { outcomeLabel: 'done', score: '99', rows: [], banners: [] } as unknown as Result;
const hudOf = (withResult = false): Hud => ({
  speed: undefined,
  count: '',
  pieces: 0,
  full: false,
  goals: CHIPS.map((chip, i) => goal(chip, i === 2 ? 'minScore' : 'minHeight')),
  result: withResult ? result : undefined,
});

const layout = hudLayout(SCREEN, INSETS);
const card = cardLayout(SCREEN, INSETS);

const chipsAfter = (hud: Hud, pills: readonly GoalPill[]): { text: string; x: number; y: number }[] => {
  const { texts, hudTexts } = setup();
  hudTexts.update(hud, layout, pills, card, undefined);
  return texts.slice(1, 4).map(({ text, x, y }) => ({ text, x, y }));
};

describe('goal chip texts', () => {
  it('sit on their pills while riding', () => {
    const pills = goalPills(layout.rideGoals, hudOf().goals);
    const chips = chipsAfter(hudOf(), pills);
    expect(chips.map((c) => c.text)).toEqual(CHIPS);
    expect(chips.map((c) => [c.x, c.y])).toEqual(pills.map((p) => [p.text.x, p.text.y]));
  });

  it('sit on their pills on the build screen', () => {
    const pills = goalPills(layout.goals, hudOf().goals);
    const chips = chipsAfter(hudOf(), pills);
    expect(chips.map((c) => c.text)).toEqual(CHIPS);
    expect(chips.map((c) => [c.x, c.y])).toEqual(pills.map((p) => [p.text.x, p.text.y]));
  });

  it('show nothing during the replay, when there are goals but no pills', () => {
    expect(chipsAfter(hudOf(), []).map((c) => c.text)).toEqual(['', '', '']);
  });

  it('show nothing for a goal that has no pill', () => {
    const pills = goalPills(layout.rideGoals, hudOf().goals).slice(0, 1);
    expect(chipsAfter(hudOf(), pills).map((c) => c.text)).toEqual(['12', '', '']);
  });

  it('show nothing under the result', () => {
    const pills = goalPills(layout.rideGoals, hudOf().goals);
    expect(chipsAfter(hudOf(true), pills).map((c) => c.text)).toEqual(['', '', '']);
    expect(chipsAfter(hudOf(true), []).map((c) => c.text)).toEqual(['', '', '']);
  });
});
