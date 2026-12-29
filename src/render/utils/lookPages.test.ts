import { describe, expect, it } from 'vitest';
import { freshProgress, type Progress } from '../../core';
import { CATALOGUE } from '../../content/skins';
import { WORLDS } from '../../content/worlds';
import { TEST_WORLD, syntheticCatalogue } from '../testFixtures';
import { clampLookPage, lookPageCount, shownSkins, wornPage } from './lookPages';

const worlds = [TEST_WORLD];
const wearing = (look: Record<string, string>): Progress => ({ ...freshProgress(), look });

describe('the pages of the look screen', () => {
  const catalogue = syntheticCatalogue({ head: 13, top: 7, hair: 11 });

  it('lists the things of one tab in the order of the catalogue', () => {
    expect(shownSkins(catalogue, worlds, 'top').map((s) => s.id)).toEqual(
      Array.from({ length: 7 }, (_, i) => `top-${String(i + 1)}`),
    );
  });

  it('leaves out what no loaded world gives', () => {
    const hidden = {
      ...catalogue,
      skins: [...catalogue.skins, { id: 'later', slot: 'head' as const, name: { pl: 'x', en: 'x' } }],
    };
    expect(shownSkins(hidden, worlds, 'head').map((s) => s.id)).not.toContain('later');
  });

  it('lists none of the rainbow things in the real wardrobe, even for a player who owns every key', () => {
    const listed = (['head', 'top'] as const).flatMap((tab) => shownSkins(CATALOGUE, WORLDS, tab).map((s) => s.id));
    for (const id of ['propeller-cap', 'hawaiian-shirt', 'top-hat']) expect(listed, id).not.toContain(id);
    expect(listed).toContain('pompom-hat');
  });

  it('holds six things on a page of head or top and five of hair', () => {
    expect([
      lookPageCount(13, 'head'),
      lookPageCount(7, 'top'),
      lookPageCount(11, 'hair'),
      lookPageCount(10, 'hair'),
    ]).toEqual([3, 2, 3, 2]);
    expect(lookPageCount(0, 'head')).toBe(1);
  });

  it('keeps a page among those there are, whatever the number of things', () => {
    expect([clampLookPage(5, 13, 'head'), clampLookPage(5, 6, 'head'), clampLookPage(-2, 13, 'head')]).toEqual([
      2, 0, 0,
    ]);
  });

  it('opens on the page of what is worn, and on the first one for what is not among the things shown', () => {
    expect(wornPage(catalogue, worlds, wearing({ head: 'head-7' }), 'head')).toBe(1);
    expect(wornPage(catalogue, worlds, wearing({ head: 'head-13' }), 'head')).toBe(2);
    expect(wornPage(catalogue, worlds, wearing({ hair: 'hair-6' }), 'hair')).toBe(1);
    expect(wornPage(catalogue, worlds, wearing({ top: 'top-6' }), 'top')).toBe(0);
    expect(wornPage(catalogue, worlds, freshProgress(), 'head')).toBe(0);
    expect(wornPage(catalogue, worlds, wearing({ head: 'gone' }), 'head')).toBe(0);
  });
});
