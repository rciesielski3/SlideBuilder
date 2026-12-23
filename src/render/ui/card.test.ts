import { describe, expect, it } from 'vitest';
import { cardItem, type CardState } from './card';

const rect = { x: 0, y: 0, width: 100, height: 100 };
const make = (state: CardState): ReturnType<typeof cardItem> =>
  cardItem({ id: 'c', rect, state, event: { type: 'back' }, texts: [], icons: [] });

describe('card template', () => {
  it.each([
    ['available', 'card'],
    ['locked', 'locked'],
    ['soon', 'soon'],
    ['selected', 'selected'],
  ] as const)('looks like a %s card for the %s state', (state, look) => {
    expect(make(state).look).toBe(look);
  });

  it('lets every card but a teaser carry its tap event', () => {
    expect(['available', 'locked', 'selected'].map((s) => make(s as CardState).event)).toEqual([
      { type: 'back' },
      { type: 'back' },
      { type: 'back' },
    ]);
    expect(make('soon').event).toBeUndefined();
  });
});
