export interface LocalizedName {
  readonly pl: string;
  readonly en: string;
}

export const WORLD_NAMES: Readonly<Record<string, LocalizedName>> = {
  w1: { pl: 'Plac zabaw', en: 'Playground' },
  w2: { pl: 'Park', en: 'Park' },
  w3: { pl: 'Zima', en: 'Winter' },
};

export const LEVEL_NAMES: Readonly<Record<string, LocalizedName>> = {
  'w1-l01': { pl: 'Pierwszy zjazd', en: 'First Slide' },
  'w1-l02': { pl: 'Na nogi!', en: 'On Your Feet!' },
  'w1-l03': { pl: 'Szybciej!', en: 'Faster!' },
  'w1-l04': { pl: 'Pierwszy hop', en: 'First Hop' },
  'w1-l05': { pl: 'Miękkie lądowanie', en: 'Soft Landing' },
  'w1-l06': { pl: 'Błyskawica', en: 'Lightning' },
  'w1-l07': { pl: 'Podwójny hop', en: 'Double Hop' },
  'w1-l08': { pl: 'Rekord prędkości', en: 'Speed Record' },
  'w1-l09': { pl: 'Potrójny hop', en: 'Triple Hop' },
  'w1-l10': { pl: 'Wielki finał', en: 'Grand Finale' },
  'w2-l01': { pl: 'Leśna ścieżka', en: 'Forest Trail' },
  'w2-l02': { pl: 'Bez garbów', en: 'No Bumps' },
  'w2-l03': { pl: 'Żabie skoki', en: 'Frog Hops' },
  'w2-l04': { pl: 'Na skróty', en: 'Shortcut' },
  'w2-l05': { pl: 'Czyste lądowanie', en: 'Clean Landing' },
  'w2-l06': { pl: 'Kręta droga', en: 'Winding Road' },
  'w2-l07': { pl: 'Zjazd o zachodzie', en: 'Sunset Run' },
  'w2-l08': { pl: 'Wiewiórcze lądowanie', en: 'Squirrel Landing' },
  'w2-l09': { pl: 'Leśny ekspres', en: 'Forest Express' },
  'w2-l10': { pl: 'Wielki dąb', en: 'The Great Oak' },
  'w3-l01': { pl: 'Pierwszy śnieg', en: 'First Snow' },
  'w3-l02': { pl: 'Ślisko!', en: 'Slippery!' },
  'w3-l03': { pl: 'Dwie zaspy', en: 'Two Drifts' },
  'w3-l04': { pl: 'Lodowe garby', en: 'Icy Humps' },
  'w3-l05': { pl: 'Bobslej', en: 'Bobsled' },
  'w3-l06': { pl: 'Zamieć', en: 'Blizzard' },
  'w3-l07': { pl: 'Trzy zaspy', en: 'Three Drifts' },
  'w3-l08': { pl: 'Zimowy slalom', en: 'Winter Slalom' },
  'w3-l09': { pl: 'Lodowy ekspres', en: 'Ice Express' },
  'w3-l10': { pl: 'Śnieżny szczyt', en: 'Snowy Peak' },
};

export const REWARD_NAMES: Readonly<Record<string, LocalizedName>> = {
  cap: { pl: 'Czapka z daszkiem', en: 'Cap' },
  hoodie: { pl: 'Bluza z kapturem', en: 'Hoodie' },
  ponytail: { pl: 'Kucyk', en: 'Ponytail' },
  crown: { pl: 'Korona', en: 'Crown' },
  emo: { pl: 'Grzywka', en: 'Side Bangs' },
  'explorer-hat': { pl: 'Kapelusz odkrywcy', en: 'Explorer Hat' },
  bald: { pl: 'Na łyso', en: 'Bald' },
  'explorer-jacket': { pl: 'Kurtka odkrywcy', en: 'Explorer Jacket' },
  'pompom-hat': { pl: 'Czapka z pomponem', en: 'Pom-Pom Hat' },
  'ski-jacket': { pl: 'Kurtka narciarska', en: 'Ski Jacket' },
};
