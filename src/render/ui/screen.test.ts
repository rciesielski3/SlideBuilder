import { describe, expect, it } from 'vitest';
import { screenHeader } from './screen';

const layout = {
  back: { x: 8, y: 8, width: 48, height: 48 },
  title: { x: 64, y: 8, width: 376, height: 48 },
  total: { x: 480, y: 8, width: 160, height: 48 },
};

describe('screen template', () => {
  const header = screenHeader(layout, 'Worlds', '12');

  it('puts a back button at the left that sends the back event', () => {
    expect(header.items).toHaveLength(1);
    expect(header.items[0]).toMatchObject({ id: 'back', rect: layout.back, event: { type: 'back' } });
    expect(header.items[0]?.icons).toEqual([{ kind: 'back', at: { x: 32, y: 32 } }]);
  });

  it('centres the title and right-aligns the counter next to a star', () => {
    expect(header.texts.map((t) => [t.text, t.originX, t.at.x])).toEqual([
      ['Worlds', 0.5, 252],
      ['12', 1, 628],
    ]);
    expect(header.icons).toEqual([{ kind: 'star', filled: true, at: { x: 500, y: 32 } }]);
  });
});
