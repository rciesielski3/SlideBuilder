import type { Locale } from './locale';

export interface TextSection {
  readonly heading: string;
  readonly body: string;
}

export const PRIVACY: Readonly<Record<Locale, readonly TextSection[]>> = {
  pl: [
    { heading: 'Wydawca', body: 'Adateo Rafał Ciesielski.' },
    {
      heading: 'Dane na urządzeniu',
      body: 'Postęp, wyniki i ustawienia są zapisane tylko na Twoim urządzeniu. Nie mamy do nich dostępu. Jeśli kopia zapasowa systemu jest włączona, Android może zapisać je na Twoim koncie Google.',
    },
    {
      heading: 'Czego w grze nie ma',
      body: 'Kont, reklam, analityki ani śledzenia. Gra nie wysyła nam żadnych danych o graczu.',
    },
    {
      heading: 'Zakupy',
      body: 'W tej wersji gry nie ma nic do kupienia. Gra zawiera bibliotekę Google Play Billing na potrzeby przyszłych, opcjonalnych pakietów.',
    },
    {
      heading: 'Usuwanie danych',
      body: '„Wyzeruj postęp” w Ustawieniach kasuje postęp. Odinstalowanie gry lub wyczyszczenie jej danych usuwa wszystko z urządzenia.',
    },
    { heading: 'Dzieci', body: 'Slide Builder jest odpowiedni dla dzieci od 6 lat.' },
    { heading: 'Pełna polityka', body: 'rciesielski.dev/privacy-policy' },
  ],
  en: [
    { heading: 'Publisher', body: 'Adateo Rafał Ciesielski.' },
    {
      heading: 'Data on your device',
      body: 'Progress, scores and settings are stored only on your device. We cannot access them. If system backup is turned on, Android may save them to your Google account.',
    },
    {
      heading: 'What the game does not have',
      body: 'Accounts, ads, analytics or tracking. The game sends us no data about the player.',
    },
    {
      heading: 'Purchases',
      body: 'There is nothing to buy in the game in this version. It includes the Google Play Billing library for future optional packs.',
    },
    {
      heading: 'Deleting data',
      body: '“Reset progress” in Settings clears the progress. Uninstalling the game or clearing its data removes everything from the device.',
    },
    { heading: 'Children', body: 'Slide Builder is suitable for children aged 6 and older.' },
    { heading: 'Full policy', body: 'rciesielski.dev/privacy-policy' },
  ],
};
