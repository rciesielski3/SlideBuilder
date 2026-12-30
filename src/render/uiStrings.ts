import { getLocale, type Locale } from './locale';

type Category = 'one' | 'few' | 'many' | 'other';
type Template = string | Readonly<Partial<Record<Category, string>>>;
type Param = string | number;

const entry = (pl: Template, en: Template): Readonly<Record<Locale, Template>> => ({ pl, en });

export const UI_STRINGS = {
  'title.top': entry('SLIDE', 'SLIDE'),
  'title.bottom': entry('BUILDER', 'BUILDER'),
  play: entry('Graj', 'Play'),
  worlds: entry('Światy', 'Worlds'),
  soon: entry('Wkrótce', 'Coming soon'),
  newWorld: entry('Nowy świat', 'New World'),
  exitHint: entry('Naciśnij wstecz jeszcze raz, aby wyjść', 'Press back again to exit'),
  build: entry('Popraw tor', 'Fix track'),
  levels: entry('Poziomy', 'Levels'),
  next: entry('Dalej', 'Next'),
  clearPrompt: entry('Usunąć cały tor?', 'Clear the whole track?'),
  clearPieces: entry(
    { one: 'Zniknie {n} klocek.', few: 'Znikną {n} klocki.', many: 'Zniknie {n} klocków.' },
    { one: '{n} piece will be removed.', other: 'All {n} pieces will be removed.' },
  ),
  confirm: entry('Usuń', 'Clear'),
  cancel: entry('Zostaw', 'Keep it'),
  speedUnit: entry('km/h', 'km/h'),
  hopCue: entry('Hop! +{bonus}', 'Hop! +{bonus}'),
  dismountCue: entry('Na nogi! +{bonus}', 'On your feet! +{bonus}'),
  fellCue: entry('Wywrotka!', 'Wipeout!'),
  finishCue: entry('Meta!', 'Finish!'),
  impactCue: entry('ŁUP!', 'BAM!'),
  replay: entry('Powtórka', 'Replay'),
  'goal.finish': entry('Dojedź do mety', 'Reach the finish'),
  'goal.minHops': entry(
    { one: 'Zrób {n} hop', few: 'Zrób {n} hopy', many: 'Zrób {n} hopów' },
    { one: 'Hop once', other: 'Hop {n} times' },
  ),
  'goal.minTopSpeed': entry('Rozpędź się do {value} km/h', 'Hit {value} km/h'),
  'goal.landOnFeet': entry('Stań na nogach', 'Land on your feet'),
  'goal.maxTime': entry('Zmieść się w {value} s', 'Finish in {value} s'),
  'goal.minScore': entry(
    { one: 'Zdobądź {n} punkt', few: 'Zdobądź {n} punkty', many: 'Zdobądź {n} punktów' },
    { one: 'Score {n} point', other: 'Score {n} points' },
  ),
  'goal.minHops.chip': entry('×{n}', '×{n}'),
  'goal.minTopSpeed.chip': entry('{value}', '{value}'),
  'goal.maxTime.chip': entry('{value}', '{value}'),
  'goal.minScore.chip': entry('{n}', '{n}'),
  // B4-result-crash: above the progress bar, so it stays one line on the narrowest card
  scoreTarget: entry('Zdobądź {n}', 'Score {n}'),
  pointsMissing: entry(
    { one: 'Brakuje {n} punktu', few: 'Brakuje {n} punktów', many: 'Brakuje {n} punktów' },
    { one: '{n} point to go', other: '{n} points to go' },
  ),
  'outcome.finished': entry('Meta!', 'Finish!'),
  'outcome.flew-off': entry('Wywrotka!', 'Wipeout!'),
  'outcome.stalled': entry('Za wolno!', 'Too slow!'),
  'outcome.timeout': entry('Koniec czasu', "Time's up"),
  'reward.title': entry('Nowa nagroda!', 'New reward!'),
  'reward.later': entry('Później', 'Later'),
  'reward.wear': entry('Załóż', 'Wear it'),
  'world.title': entry('Nowy świat!', 'New world!'),
  'world.go': entry('Jedziemy!', "Let's go!"),
  look: entry('Wygląd', 'Look'),
  'look.head': entry('Głowa', 'Head'),
  'look.top': entry('Góra', 'Top'),
  'look.hair': entry('Włosy', 'Hair'),
  'unlock.level': entry('Ukończ poziom {where}', 'Finish level {where}'),
  'unlock.stars': entry('Zdobądź 3 gwiazdki na poziomie {where}', 'Get 3 stars on level {where}'),
  'unlock.orKey': entry('albo użyj klucza', 'or use a key'),
  'unlock.use': entry('Użyj (masz {n})', 'Use (you have {n})'),
  settings: entry('Ustawienia', 'Settings'),
  language: entry('Język', 'Language'),
  sound: entry('Dźwięki', 'Sounds'),
  vibration: entry('Wibracje', 'Vibration'),
  about: entry('O grze', 'About'),
  version: entry('Wersja {value}', 'Version {value}'),
  resetProgress: entry('Wyzeruj postęp', 'Reset progress'),
  resetPrompt: entry('Wyzerować postęp?', 'Reset progress?'),
  resetLoss: entry(
    {
      one: 'Stracisz {n} gwiazdkę i wszystkie rekordy.',
      few: 'Stracisz {n} gwiazdki i wszystkie rekordy.',
      many: 'Stracisz {n} gwiazdek i wszystkie rekordy.',
    },
    { one: 'You will lose {n} star and all your bests.', other: 'You will lose {n} stars and all your bests.' },
  ),
  reset: entry('Wyzeruj', 'Reset'),
  adults: entry('Dla dorosłych', 'For Grown-Ups'),
  gatePrompt: entry('Wpisz swój rok urodzenia', 'Enter your year of birth'),
  keys: entry('Klucze', 'Keys'),
  'keys.lead': entry('1 klucz = 1 dowolna rzecz do wyglądu.', '1 key unlocks any 1 item.'),
  'keys.left': entry('Do odblokowania zostało: {n}', 'Items left to unlock: {n}'),
  'keys.pack.keys_1': entry('1 klucz', '1 key'),
  'keys.pack.keys_3': entry('3 klucze', '3 keys'),
  'keys.pack.keys_all': entry('Wszystkie rzeczy*', 'All items*'),
  'keys.note.once': entry(
    'Każdy pakiet kupujesz raz. Bez abonamentu.',
    'Each pack is a one-time purchase. No subscription.',
  ),
  'keys.note.google': entry(
    'Płatności i zwroty obsługuje Google Play.',
    'Payments and refunds are handled by Google Play.',
  ),
  'keys.note.trophies': entry('*\u00a0Oprócz trofeów za 3\u00a0gwiazdki.', '*\u00a0Except 3\u2011star trophies.'),
  'keys.restore': entry('Przywróć zakupy', 'Restore purchases'),
  'keys.owned': entry('Kupione', 'Owned'),
  'keys.restored': entry('Zakupy przywrócone.', 'Purchases restored.'),
  'keys.notFound': entry('Nie znaleziono zakupów.', 'No purchases found.'),
  'keys.loading': entry('Ładowanie cen…', 'Loading prices…'),
  'keys.noPrices': entry(
    'Ceny są niedostępne. Sprawdź połączenie.',
    'Prices are not available. Check your connection.',
  ),
  'keys.noPrice': entry('Brak ceny', 'No price'),
  'keys.priceLoading': entry('…', '…'),
  'keys.retry': entry('Spróbuj ponownie', 'Try again'),
  'keys.pending': entry(
    'Płatność czeka na potwierdzenie. Pakiet pojawi się, gdy Google Play ją zatwierdzi.',
    'Your payment is waiting for approval. The pack will appear when Google Play confirms it.',
  ),
  'keys.offline': entry('Nie można połączyć się z Google Play.', "Can't reach Google Play."),
  'keys.failed': entry('Coś poszło nie tak. Spróbuj ponownie.', 'Something went wrong. Please try again.'),
  'keys.reason.refunded': entry(
    'Niedostępne po zwrocie: klucze zostały już użyte.',
    'Not available after a refund: the keys were already used.',
  ),
  'keys.reason.covered': entry(
    'Masz już klucze na wszystkie pozostałe rzeczy.',
    'You already have keys for all the remaining items.',
  ),
  'keys.reason.none': entry('Masz już wszystkie rzeczy.', 'You already have all the items.'),
  'keys.reason.tooFew': entry('Zostało za mało rzeczy do odblokowania.', 'Not enough items left to unlock.'),
  contact: entry('Napisz do nas', 'Contact us'),
  privacyOnline: entry('Polityka prywatności w internecie', 'Privacy policy online'),
  appName: entry('Slide Builder', 'Slide Builder'),
  tagline: entry('Zbuduj. Zjedź. Wyląduj!', 'Build. Ride. Land it!'),
  'bootError.title': entry('Nie udało się uruchomić gry', 'The game could not start'),
  'bootError.advice': entry(
    'Zaktualizuj Android System WebView i spróbuj ponownie.',
    'Update Android System WebView and try again.',
  ),
  copyright: entry('© 2026 Adateo Rafał Ciesielski', '© 2026 Adateo Rafał Ciesielski'),
  noAds: entry('Bez reklam i bez kont', 'No ads, no accounts'),
  offline: entry('Gra działa bez internetu', 'Works offline'),
  privacy: entry('Prywatność', 'Privacy'),
  licences: entry('Licencje', 'Licences'),
  sourceCode: entry('Kod źródłowy: {url}', 'Source code: {url}'),
} as const satisfies Readonly<Record<string, Readonly<Record<Locale, Template>>>>;

export type UiKey = keyof typeof UI_STRINGS;

const category = (locale: Locale, n: number): Category => {
  if (n === 1) return 'one';
  if (locale === 'en') return 'other';
  const lastTwo = n % 100;
  const last = n % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'few' : 'many';
};

export const formatNumber = (n: number, locale: Locale = getLocale()): string =>
  locale === 'pl' ? String(n).replace('.', ',') : String(n);

export const templateTexts = (template: Template): readonly string[] =>
  typeof template === 'string' ? [template] : Object.values(template);

export const t = (key: UiKey, params: Readonly<Record<string, Param>> = {}): string => {
  const locale = getLocale();
  const template: Template = UI_STRINGS[key][locale];
  const text =
    typeof template === 'string'
      ? template
      : (template[category(locale, Number(params.n))] ?? template.other ?? template.many ?? '');
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params[name];
    return value === undefined ? placeholder : typeof value === 'number' ? formatNumber(value, locale) : value;
  });
};
