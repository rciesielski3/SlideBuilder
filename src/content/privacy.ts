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
      body: 'Postęp, wyniki i ustawienia są zapisane na Twoim urządzeniu. Nie mamy do nich dostępu. Jeśli kopia zapasowa systemu jest włączona, Android może zapisać je także na Twoim koncie Google.',
    },
    {
      heading: 'Czego w grze nie ma',
      body: 'Kont, reklam, własnej analityki ani śledzenia. Gra nie wysyła nam żadnych danych o graczu.',
    },
    {
      heading: 'Odnośniki',
      body: 'W części „Dla dorosłych” są odnośniki do naszej strony: kontakt i polityka prywatności. Otwiera je przeglądarka telefonu.',
    },
    {
      heading: 'Zakupy',
      body: 'W części „Dla dorosłych” można kupić opcjonalne pakiety kluczy, którymi odblokowuje się rzeczy w „Wyglądzie”. Wejście do tej części wymaga podania roku urodzenia; rok jest sprawdzany na urządzeniu i nie jest zapisywany ani wysyłany. Płatności, ceny i zwroty obsługuje Google Play, a my nie widzimy danych płatniczych. Gra pyta Google Play, jakie pakiety posiadasz. Na urządzeniu zapisuje posiadane pakiety i rzeczy odblokowane kluczem; kopia zapasowa systemu, jeśli jest włączona, może zapisać je także na Twoim koncie Google. Biblioteka Google Play Billing może wysyłać do Google dane diagnostyczne o swoim działaniu. My ich nie otrzymujemy.',
    },
    {
      heading: 'Usuwanie danych',
      body: '„Wyzeruj postęp” w Ustawieniach kasuje gwiazdki, rekordy i zdobyte nagrody. Język, zakupy i rzeczy odblokowane kluczem zostają. Jeśli rzecz była też zdobyta poziomem, znika, a jej klucz wraca. Odinstalowanie gry lub wyczyszczenie jej danych usuwa wszystko z urządzenia.',
    },
    { heading: 'Dzieci', body: 'Slide Builder jest odpowiedni dla dzieci od 6 lat.' },
    { heading: 'Pełna polityka', body: 'rciesielski.dev/privacy-policy' },
  ],
  en: [
    { heading: 'Publisher', body: 'Adateo Rafał Ciesielski.' },
    {
      heading: 'Data on your device',
      body: 'Progress, scores and settings are stored on your device. We cannot access them. If system backup is turned on, Android may also save them to your Google account.',
    },
    {
      heading: 'What the game does not have',
      body: 'Accounts, ads, analytics of our own or tracking. The game sends us no data about the player.',
    },
    {
      heading: 'Links',
      body: "The For Grown-Ups area has links to our website: contact and the privacy policy. They open in your phone's browser.",
    },
    {
      heading: 'Purchases',
      body: 'In the “For Grown-Ups” area you can buy optional key packs, which unlock things in “Look”. Entering this area requires your year of birth; the year is checked on the device and is not stored or sent. Payments, prices and refunds are handled by Google Play, and we do not see your payment details. The game asks Google Play which packs you own. On the device it stores the packs you own and the things unlocked with a key; if system backup is turned on, it may also save them to your Google account. The Google Play Billing library may send Google diagnostic data about how it works. We do not receive it.',
    },
    {
      heading: 'Deleting data',
      body: '“Reset progress” in Settings clears stars, bests and earned rewards. The language, purchases and things unlocked with a key stay. If such a thing was also earned by a level, it disappears and its key comes back. Uninstalling the game or clearing its data removes everything from the device.',
    },
    { heading: 'Children', body: 'Slide Builder is suitable for children aged 6 and older.' },
    { heading: 'Full policy', body: 'rciesielski.dev/privacy-policy' },
  ],
};
