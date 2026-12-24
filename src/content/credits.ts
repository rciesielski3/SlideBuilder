import nunitoLicence from '@fontsource/nunito/LICENSE?raw';
import capacitorAndroidLicence from '@capacitor/android/LICENSE?raw';
import capacitorAppLicence from '@capacitor/app/LICENSE?raw';
import capacitorCoreLicence from '@capacitor/core/LICENSE?raw';
import capacitorPreferencesLicence from '@capacitor/preferences/LICENSE?raw';
import capacitorOrientationLicence from '@capacitor/screen-orientation/LICENSE?raw';
import nativePurchasesLicence from '@capgo/native-purchases/LICENSE?raw';
// these two packages do not list their licence in "exports", so only a path reaches it
import phaserLicence from '../../node_modules/phaser/LICENSE.md?raw';
import planckLicence from '../../node_modules/planck/LICENSE.txt?raw';

export interface Credit {
  /** The font's name, or the npm package name of a library. */
  readonly name: string;
  readonly kind: 'font' | 'library';
  readonly author: string;
  readonly licence: string;
  readonly licenceText: string;
  readonly source?: string;
}

const MIT = 'MIT License';

export const CREDITS: readonly Credit[] = [
  {
    name: 'Nunito',
    kind: 'font',
    author: 'The Nunito Project Authors',
    licence: 'SIL Open Font License 1.1',
    licenceText: nunitoLicence,
  },
  {
    name: 'phaser',
    kind: 'library',
    author: 'Richard Davey, Phaser Studio Inc.',
    licence: MIT,
    licenceText: phaserLicence,
  },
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
];
