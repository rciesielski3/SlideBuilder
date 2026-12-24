import { describe, expect, it } from 'vitest';
import { panelRows, rowItems } from './panel';

const panel = { x: 100, y: 62, width: 600, height: 286 };
const [first, second, third] = panelRows(panel, 6);

describe('panel template', () => {
  it('lays rows out in two columns, 16 dp from the panel edge and 64 dp apart', () => {
    expect(first).toEqual({ x: 116, y: 78, width: 276, height: 56 });
    expect(second).toEqual({ x: 408, y: 78, width: 276, height: 56 });
    expect(third).toEqual({ x: 116, y: 142, width: 276, height: 56 });
    expect(panelRows(panel, 6).map((r) => r.y)).toEqual([78, 78, 142, 142, 206, 206]);
  });

  it('stacks the rows across the whole panel in one column', () => {
    expect(panelRows(panel, 2, 1)).toEqual([
      { x: 116, y: 78, width: 568, height: 56 },
      { x: 116, y: 142, width: 568, height: 56 },
    ]);
  });

  it('turns a toggle into a tappable strip with a switch', () => {
    const [row] = rowItems('sound', first ?? panel, 'Sound', { kind: 'toggle', on: true }, { type: 'play' });
    expect(row?.look).toBe('row');
    expect(row?.event).toEqual({ type: 'play' });
    expect(row?.icons).toEqual([{ kind: 'switch', on: true, at: { x: 116 + 276 - 14 - 30, y: 106 } }]);
    expect(row?.texts[0]?.text).toBe('Sound');
  });

  it('marks a link with a chevron and a gated link with a lock as well', () => {
    const link = rowItems('about', first ?? panel, 'About', { kind: 'link' }, { type: 'play' })[0];
    const gate = rowItems('adults', first ?? panel, 'Adults', { kind: 'gate' }, { type: 'play' })[0];
    expect(link?.icons.map((i) => i.kind)).toEqual(['chevron']);
    expect(gate?.icons.map((i) => i.kind)).toEqual(['chevron', 'lock']);
  });

  it('adds one button per option to a choice and highlights the selected one', () => {
    const options = [
      { label: 'PL', event: { type: 'back' } as const },
      { label: 'EN', event: { type: 'play' } as const },
    ];
    const [row, pl, en] = rowItems('language', first ?? panel, 'Language', { kind: 'choice', options, selected: 1 });
    expect(row?.event).toBeUndefined();
    expect([pl?.look, en?.look]).toEqual(['segment', 'chosen']);
    expect([pl?.event, en?.event]).toEqual([{ type: 'back' }, { type: 'play' }]);
    expect(pl?.rect).toEqual({ x: 116 + 276 - 14 - 108, y: 82, width: 50, height: 48 });
    expect(en?.rect.x).toBe((pl?.rect.x ?? 0) + 54);
  });
});
