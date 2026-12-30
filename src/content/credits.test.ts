import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import sounds from './sounds.json';
import { APACHE, APACHE_TEXT, CREDITS } from './credits';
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

  it('credits the author and licence of every third-party sound file', () => {
    const thirdParty = sounds.filter((entry) => 'retrieved' in entry);
    expect(thirdParty.length).toBeGreaterThan(0);
    for (const entry of thirdParty) {
      const found = CREDITS.find((c) => c.kind === 'sound' && c.author === entry.author);
      expect(found?.licence).toContain(entry.licence.replace(' 1.0', ''));
      expect(found?.components).toContain(entry.source);
    }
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

  it.each([
    ['AndroidX', ['androidx.appcompat', 'androidx.core', 'androidx.lifecycle', 'androidx.webkit']],
    ['Kotlin', ['kotlin-stdlib', 'kotlinx-coroutines', 'kotlinx-serialization-core', 'org.jetbrains:annotations']],
    ['Google DataTransport, Firebase Encoders', ['transport-runtime', 'firebase-encoders']],
    ['Guava ListenableFuture', ['com.google.guava:listenablefuture']],
  ])('credits the Android libraries of %s under the Apache licence', (name, components) => {
    expect(credit(name)?.licence).toBe(APACHE);
    expect(credit(name)?.components).toEqual(expect.arrayContaining(components));
  });

  it('has the whole Apache licence text', () => {
    expect(APACHE_TEXT).toContain('Version 2.0, January 2004');
    expect(APACHE_TEXT).toContain('END OF TERMS AND CONDITIONS');
  });

  it('names the SDK licence of Google Play Billing and Play services with its address', () => {
    const google = credit('Google Play Billing, Google Play services');
    expect(google).toMatchObject({
      licence: 'Android Software Development Kit License',
      licenceUrl: 'https://developer.android.com/studio/terms.html',
    });
    expect(google?.components).toEqual(
      expect.arrayContaining(['com.android.billingclient:billing', 'play-services-basement']),
    );
  });

  it.each([
    'Copyright (c) 2008 Kohsuke Kawaguchi and codehaus.org.',
    'Copyright (c) 2007-2009, JSR305 expert group',
    'Copyright 2008, Google Inc.',
    'Copyright (c) 2009 The RE2 Authors.',
    'Copyright (c) 2008-2011, Susumu Yata',
    'Jean-loup Gailly and Mark Adler',
    'Unicode, Inc.',
    'PCRE LICENCE',
  ])('keeps the notice "%s" from the Google Play libraries', (notice) => {
    expect(credit('Open-source code in the Google Play libraries')?.licenceText).toContain(notice);
  });

  it.each([
    ['react-native-image-crop-picker', 'Copyright (c) 2017 Ivan Pusic'],
    ['Chromium', 'The Chromium Authors'],
    ['ThreeTen backport', 'Stephen Colebourne & Michael Nascimento Santos'],
    ['Boost special math functions', 'Boost Software License - Version 1.0'],
  ])('credits %s, which is built into an Android library, with its own notice', (name, notice) => {
    expect(credit(name)?.licenceText).toContain(notice);
  });

  it('gives every credit a licence text, a licence address or the shared Apache text', () => {
    const without = CREDITS.filter((c) => !c.licenceText && !c.licenceUrl && c.licence !== APACHE);
    expect(without).toEqual([]);
  });
});
