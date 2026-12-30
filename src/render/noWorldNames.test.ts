import { describe, expect, it } from 'vitest';
import themes from '../content/themes.json';
import { WORLDS } from '../content/worlds';

const sources = import.meta.glob<string>(
  ['./**/*.ts', '!./**/*.test.ts', '!./testFixtures.ts', '!./recordedRides.ts', '../content/themes.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const names = [...WORLDS.flatMap((w) => [w.id, w.theme]), ...Object.keys(themes)];

describe('render code', () => {
  it('scans the backdrop sources', () => {
    expect(Object.keys(sources)).toEqual(expect.arrayContaining(['./backdrop.ts', './paintBackdrop.ts']));
  });

  it('never branches on a world or theme name', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) =>
      names.filter((name) => new RegExp(`['"\`]${name}['"\`]`).test(source)).map((name) => `${file}: ${name}`),
    );
    expect(offenders).toEqual([]);
  });
});
