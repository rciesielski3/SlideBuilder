import nunitoLicence from '@fontsource/nunito/LICENSE?raw';

export interface Credit {
  readonly name: string;
  readonly kind: 'font';
  readonly author: string;
  readonly licence: string;
  readonly licenceText: string;
}

export const CREDITS: readonly Credit[] = [
  {
    name: 'Nunito',
    kind: 'font',
    author: 'The Nunito Project Authors',
    licence: 'SIL Open Font License 1.1',
    licenceText: nunitoLicence,
  },
];
