export const PALETTE = {
  sky: 0xf1faee,
  ink: 0x1d3557,
  surface: 0xffffff,
  strip: 0xd8e8e4,
  track: 0x457b9d,
  ground: 0x2a9d8f,
  tower: 0x8d99ae,
  go: 0x2a9d8f,
  torso: 0xff6b35,
  head: 0xf4a261,
  arm: 0xc44d24,
  star: 0xf4b400,
  fail: 0xd62828,
  muted: 0x8f6f7e,
} as const;

export const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

export const FONT_FAMILY =
  'Nunito, ui-rounded, "SF Pro Rounded", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif';

export const TEXT_SIZE = { label: 18, body: 22, speed: 36, score: 56 } as const;

export const textStyle = (
  size: number,
  colour: number = PALETTE.ink,
): { fontFamily: string; fontSize: number; fontStyle: string; color: string } => ({
  fontFamily: FONT_FAMILY,
  fontSize: size,
  fontStyle: 'bold',
  color: css(colour),
});
