import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { CREDITS } from './credits';
import earcutSource from '../../node_modules/phaser/src/geom/polygon/Earcut.js?raw';
import matterSource from '../../node_modules/phaser/src/physics/matter-js/lib/license.js?raw';
import psrdnoiseSource from '../../node_modules/phaser/src/math/HashSimplex.js?raw';
import simplifySource from '../../node_modules/phaser/src/geom/polygon/Simplify.js?raw';

const withoutCommentMarks = (text: string): string =>
  text
    .replace(/^[ \t]*(?:\/\/|\/?\*+\/?)/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

const credit = (name: string): (typeof CREDITS)[number] | undefined => CREDITS.find((c) => c.name === name);

describe('credits', () => {
  it('lists Nunito under the SIL Open Font License with the full licence text', () => {
    expect(credit('Nunito')).toMatchObject({ kind: 'font', licence: 'SIL Open Font License 1.1' });
    expect(credit('Nunito')?.licenceText).toContain('SIL OPEN FONT LICENSE');
  });

  it.each([...Object.keys(pkg.dependencies), '@capacitor/android'])('credits %s with its licence text', (name) => {
    expect(credit(name)?.licenceText).toMatch(/Permission is hereby granted|Mozilla Public License/);
  });

  it('names the MPL-2.0 of the purchases plugin and where its source is', () => {
    expect(credit('@capgo/native-purchases')).toMatchObject({
      licence: 'MPL-2.0',
      source: 'https://github.com/Cap-go/capacitor-native-purchases',
    });
    expect(credit('@capgo/native-purchases')?.licenceText).toContain('Mozilla Public License Version 2.0');
  });

  it.each([
    ['eventemitter3', 'Copyright (c) 2014 Arnout Kazemier', 'Permission is hereby granted, free of charge'],
    ['matter-js', 'Copyright (c) Liam Brummitt and contributors.', 'Permission is hereby granted, free of charge'],
    ['earcut', 'Copyright (c) 2016, Mapbox', 'Permission to use, copy, modify, and/or distribute this software'],
    ['simplify-js', 'Copyright (c) 2017, Vladimir Agafonkin', 'Redistributions in binary form must reproduce'],
    ['poly-decomp', 'Copyright (c) 2013 Stefan Hedman', 'Permission is hereby granted, free of charge'],
    ['rbush', 'Copyright (c) 2024 Volodymyr Agafonkin', 'Permission is hereby granted, free of charge'],
    ['psrdnoise', 'Copyright (c) 2021 Stefan Gustavson and Ian McEwan', 'Published under the MIT license'],
  ])('credits %s, which is built into Phaser, with its own notice', (name, copyright, terms) => {
    expect(credit(name)?.licenceText).toContain(copyright);
    expect(credit(name)?.licenceText).toContain(terms);
  });

  it.each([
    ['matter-js', matterSource],
    ['earcut', earcutSource],
    ['simplify-js', simplifySource],
    ['psrdnoise', psrdnoiseSource],
  ])('keeps the copied notice of %s equal to the one in the installed Phaser', (name, source) => {
    const copied = credit(name)?.licenceText;
    expect(copied).toBeTruthy();
    expect(withoutCommentMarks(source)).toContain(withoutCommentMarks(copied ?? ''));
  });
});
