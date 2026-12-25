import { describe, expect, it } from 'vitest';
import { screenHeader } from './screen';

const layout = {
  back: { x: 8, y: 8, width: 48, height: 48 },
  title: { x: 64, y: 12, width: 400, height: 40 },
  total: { x: 520, y: 12, width: 112, height: 40 },
};

describe('screen template', () => {
  const header = screenHeader(layout, 'Worlds', '12');
  const byId = (id: string): (typeof header.items)[number] | undefined => header.items.find((i) => i.id === id);

  it('puts a back button with a chevron at the left that sends the back event', () => {
    expect(byId('back')).toMatchObject({ rect: layout.back, look: 'button', event: { type: 'back' } });
    expect(byId('back')?.icons).toEqual([{ kind: 'back', at: { x: 32, y: 32 } }]);
  });

  it('puts the title in a pill as wide as its text needs, which no tap reaches', () => {
    const title = byId('title');
    expect(title).toMatchObject({ look: 'pill', rect: { x: 64, y: 12, height: 40, width: 6 * 11 + 40 } });
    expect(title?.event).toBeUndefined();
    expect(title?.texts.map((t) => [t.text, t.originX, t.at.x])).toEqual([['Worlds', 0.5, 64 + 53]]);
    expect(screenHeader(layout, 'x'.repeat(80), '1').items.find((i) => i.id === 'title')?.rect.width).toBe(400);
  });

  it('starts the counter right after its star, inside a pill', () => {
    const total = byId('total');
    expect(total?.look).toBe('pill');
    const [star] = total?.icons ?? [];
    const [count] = total?.texts ?? [];
    expect(star).toMatchObject({ kind: 'star', filled: true, at: { x: 540, y: 32 } });
    expect(count).toMatchObject({ text: '12', originX: 0, at: { x: 560, y: 32 } });
  });

  it('draws a key before the counter when asked to', () => {
    const total = screenHeader(layout, 'Look', '2', 'key').items.find((i) => i.id === 'total');
    expect(total?.icons).toEqual([{ kind: 'key', at: { x: 540, y: 32 } }]);
    expect(total?.texts.map((t) => t.text)).toEqual(['2']);
  });

  it('leaves the counter out on a screen without one', () => {
    expect(screenHeader(layout, 'Settings').items.map((i) => i.id)).toEqual(['back', 'title']);
  });
});
