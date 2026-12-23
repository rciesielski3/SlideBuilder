import { describe, expect, it, vi } from 'vitest';
import { FONT_FAMILY } from '../theme';
import { FONT_SAMPLE, loadUiFonts, UI_FONT } from './fonts';

describe('loadUiFonts', () => {
  it('loads the bold UI face with the Polish letters and then waits for the document fonts', async () => {
    const order: string[] = [];
    const load = vi.fn((): Promise<FontFace[]> => {
      order.push('load');
      return Promise.resolve([]);
    });
    const ready = Promise.resolve({} as FontFaceSet).then((set) => {
      order.push('ready');
      return set;
    });
    await loadUiFonts({ load, ready });
    expect(load).toHaveBeenCalledWith(UI_FONT, FONT_SAMPLE);
    expect(order).toEqual(['load', 'ready']);
  });

  it('asks for the bundled family first and covers every Polish letter', () => {
    expect(UI_FONT).toContain(FONT_FAMILY);
    expect(FONT_FAMILY.startsWith('Nunito,')).toBe(true);
    expect(FONT_SAMPLE).toContain('Zażółć gęślą jaźń');
    for (const letter of 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ') expect(FONT_SAMPLE).toContain(letter);
  });

  it('still resolves when a font fails to load so the game can start with the fallback', async () => {
    const load = vi.fn((): Promise<FontFace[]> => Promise.reject(new Error('blocked')));
    await expect(loadUiFonts({ load, ready: Promise.resolve({} as FontFaceSet) })).resolves.toBeUndefined();
  });
});
