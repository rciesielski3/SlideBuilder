import nunitoLicence from '@fontsource/nunito/LICENSE?raw';
import capacitorAndroidLicence from '@capacitor/android/LICENSE?raw';
import capacitorAppLicence from '@capacitor/app/LICENSE?raw';
import capacitorCoreLicence from '@capacitor/core/LICENSE?raw';
import capacitorHapticsLicence from '@capacitor/haptics/LICENSE?raw';
import capacitorPreferencesLicence from '@capacitor/preferences/LICENSE?raw';
import capacitorOrientationLicence from '@capacitor/screen-orientation/LICENSE?raw';
import nativePurchasesLicence from '@capgo/native-purchases/LICENSE?raw';
// these two packages do not list their licence in "exports", so only a path reaches it
import phaserLicence from '../../node_modules/phaser/LICENSE.md?raw';
import planckLicence from '../../node_modules/planck/LICENSE.txt?raw';
// code built into Phaser; the texts are verbatim copies from the installed packages,
// or from the upstream repository where Phaser ships none (poly-decomp, rbush)
import earcutLicence from './licences/earcut.txt?raw';
import eventEmitterLicence from './licences/eventemitter3.txt?raw';
import matterLicence from './licences/matter-js.txt?raw';
import polyDecompLicence from './licences/poly-decomp.txt?raw';
import psrdnoiseLicence from './licences/psrdnoise.txt?raw';
import rbushLicence from './licences/rbush.txt?raw';
import simplifyLicence from './licences/simplify-js.txt?raw';
// code built into the Android libraries: Capacitor's sources, the Kotlin standard library
// and the third_party_licenses.txt files that Google ships in its own archives
import apacheLicence from './licences/apache-2.0.txt?raw';
import boostLicence from './licences/boost.txt?raw';
import chromiumLicence from './licences/chromium.txt?raw';
import googlePlayLibrariesLicences from './licences/google-play-libraries.txt?raw';
import cropPickerLicence from './licences/react-native-image-crop-picker.txt?raw';
import threetenbpLicence from './licences/threetenbp.txt?raw';

export interface Credit {
  /** The font's name, the npm package name of a library, the name of a family of Android libraries or of a sound pack. */
  readonly name: string;
  readonly kind: 'font' | 'library' | 'sound';
  readonly author: string;
  readonly licence: string;
  /** Left out for the shared Apache text and for a licence that is only given by its address. */
  readonly licenceText?: string;
  readonly licenceUrl?: string;
  readonly source?: string;
  readonly components?: readonly string[];
}

const MIT = 'MIT License';
export const APACHE = 'Apache License 2.0';
export const APACHE_TEXT = apacheLicence;

export const CREDITS: readonly Credit[] = [
  {
    name: 'Nunito',
    kind: 'font',
    author: 'The Nunito Project Authors',
    licence: 'SIL Open Font License 1.1',
    licenceText: nunitoLicence,
  },
  {
    name: 'Kenney Interface Sounds',
    kind: 'sound',
    author: 'Kenney (kenney.nl)',
    licence: 'CC0 1.0 Universal',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    components: ['https://kenney.nl/assets/interface-sounds'],
  },
  {
    name: 'phaser',
    kind: 'library',
    author: 'Richard Davey, Phaser Studio Inc.',
    licence: MIT,
    licenceText: phaserLicence,
  },
  { name: 'eventemitter3', kind: 'library', author: 'Arnout Kazemier', licence: MIT, licenceText: eventEmitterLicence },
  { name: 'matter-js', kind: 'library', author: 'Liam Brummitt', licence: MIT, licenceText: matterLicence },
  { name: 'earcut', kind: 'library', author: 'Mapbox', licence: 'ISC License', licenceText: earcutLicence },
  {
    name: 'simplify-js',
    kind: 'library',
    author: 'Vladimir Agafonkin',
    licence: 'BSD 2-Clause License',
    licenceText: simplifyLicence,
  },
  {
    name: 'psrdnoise',
    kind: 'library',
    author: 'Stefan Gustavson, Ian McEwan',
    licence: MIT,
    licenceText: psrdnoiseLicence,
  },
  { name: 'poly-decomp', kind: 'library', author: 'Stefan Hedman', licence: MIT, licenceText: polyDecompLicence },
  { name: 'rbush', kind: 'library', author: 'Volodymyr Agafonkin', licence: MIT, licenceText: rbushLicence },
  { name: 'planck', kind: 'library', author: 'Erin Catto, Ali Shakiba', licence: MIT, licenceText: planckLicence },
  {
    name: '@capacitor/core',
    kind: 'library',
    author: 'Drifty Co.',
    licence: MIT,
    licenceText: capacitorCoreLicence,
  },
  {
    name: '@capacitor/android',
    kind: 'library',
    author: 'Drifty Co.',
    licence: MIT,
    licenceText: capacitorAndroidLicence,
  },
  { name: '@capacitor/app', kind: 'library', author: 'Ionic', licence: MIT, licenceText: capacitorAppLicence },
  {
    name: '@capacitor/haptics',
    kind: 'library',
    author: 'Ionic',
    licence: MIT,
    licenceText: capacitorHapticsLicence,
  },
  {
    name: '@capacitor/preferences',
    kind: 'library',
    author: 'Ionic',
    licence: MIT,
    licenceText: capacitorPreferencesLicence,
  },
  {
    name: '@capacitor/screen-orientation',
    kind: 'library',
    author: 'Ionic',
    licence: MIT,
    licenceText: capacitorOrientationLicence,
  },
  {
    name: '@capgo/native-purchases',
    kind: 'library',
    author: 'Martin Donadieu',
    licence: 'MPL-2.0',
    licenceText: nativePurchasesLicence,
    source: 'https://github.com/Cap-go/capacitor-native-purchases',
  },
  {
    name: 'react-native-image-crop-picker',
    kind: 'library',
    author: 'Ivan Pusic',
    licence: MIT,
    licenceText: cropPickerLicence,
  },
  {
    name: 'Chromium',
    kind: 'library',
    author: 'The Chromium Authors',
    licence: 'BSD 3-Clause License',
    licenceText: chromiumLicence,
  },
  {
    name: 'AndroidX',
    kind: 'library',
    author: 'The Android Open Source Project',
    licence: APACHE,
    components: [
      'androidx.activity',
      'androidx.annotation',
      'androidx.appcompat',
      'androidx.arch.core',
      'androidx.collection',
      'androidx.compose.runtime',
      'androidx.concurrent',
      'androidx.coordinatorlayout',
      'androidx.core',
      'androidx.cursoradapter',
      'androidx.customview',
      'androidx.drawerlayout',
      'androidx.emoji2',
      'androidx.fragment',
      'androidx.interpolator',
      'androidx.lifecycle',
      'androidx.loader',
      'androidx.navigationevent',
      'androidx.profileinstaller',
      'androidx.resourceinspection',
      'androidx.savedstate',
      'androidx.startup',
      'androidx.tracing',
      'androidx.vectordrawable',
      'androidx.versionedparcelable',
      'androidx.viewpager',
      'androidx.webkit',
      'androidx.window',
    ],
  },
  {
    name: 'Android UriMatcher, WebViewLocalServer',
    kind: 'library',
    author: 'The Android Open Source Project, Google Inc.',
    licence: APACHE,
  },
  {
    name: 'Kotlin',
    kind: 'library',
    author: 'JetBrains s.r.o. and Kotlin Programming Language contributors',
    licence: APACHE,
    components: ['kotlin-stdlib', 'kotlinx-coroutines', 'kotlinx-serialization-core', 'org.jetbrains:annotations'],
  },
  {
    name: 'ThreeTen backport',
    kind: 'library',
    author: 'Stephen Colebourne, Michael Nascimento Santos',
    licence: 'BSD 3-Clause License',
    licenceText: threetenbpLicence,
  },
  {
    name: 'Boost special math functions',
    kind: 'library',
    author: 'Eric Ford, Hubert Holin',
    licence: 'Boost Software License 1.0',
    licenceText: boostLicence,
  },
  {
    name: 'Google DataTransport, Firebase Encoders',
    kind: 'library',
    author: 'Google LLC',
    licence: APACHE,
    components: [
      'transport-api',
      'transport-backend-cct',
      'transport-runtime',
      'firebase-encoders',
      'firebase-encoders-json',
      'firebase-encoders-proto',
    ],
  },
  {
    name: 'Guava ListenableFuture',
    kind: 'library',
    author: 'The Guava Authors',
    licence: APACHE,
    components: ['com.google.guava:listenablefuture'],
  },
  { name: 'JSpecify', kind: 'library', author: 'The JSpecify Authors', licence: APACHE },
  { name: 'javax.inject', kind: 'library', author: 'The JSR-330 Expert Group', licence: APACHE },
  {
    name: 'Google Play Billing, Google Play services',
    kind: 'library',
    author: 'Google',
    licence: 'Android Software Development Kit License',
    licenceUrl: 'https://developer.android.com/studio/terms.html',
    components: [
      'com.android.billingclient:billing',
      'play-services-base',
      'play-services-basement',
      'play-services-location',
      'play-services-places-placereport',
      'play-services-tasks',
    ],
  },
  {
    name: 'Open-source code in the Google Play libraries',
    kind: 'library',
    author: 'Google and the authors named below',
    licence: 'Licences below; for the listed components Apache License 2.0',
    licenceText: googlePlayLibrariesLicences,
    components: [
      'apksig',
      'Dagger',
      'Error Prone',
      'FlatBuffers',
      'Google Auto',
      'Guava',
      'HighwayHash',
      'Jakarta Inject',
      'JSR 250',
      'JsInterop Annotations',
      'kotlinx.atomicfu',
    ],
  },
];
