import { FONT_FAMILY, TEXT_SIZE } from '../theme';

// one sample per unicode-range subset the bundle ships: plain latin and the Polish letters from latin-ext
export const FONT_SAMPLE =
  'Aa0 \u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c\u0104\u0106\u0118\u0141\u0143\u00d3\u015a\u0179\u017b';

export const UI_FONT = `bold ${String(TEXT_SIZE.label)}px ${FONT_FAMILY}`;

type FontLoader = Pick<FontFaceSet, 'load' | 'ready'>;

export const loadUiFonts = async (fonts: FontLoader): Promise<void> => {
  try {
    await fonts.load(UI_FONT, FONT_SAMPLE);
    await fonts.ready;
  } catch {
    // a missing font only changes metrics; the fallback stack still draws the game
  }
};
