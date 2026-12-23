export const PALETTE = {
  sky: 0xbfe6ff,
  hills: 0xa5d8b0,
  ground: 0x57b65a,
  track: 0xff7a1a,
  tower: 0x3f7fd6,
  ink: 0x1b2a4a,
  muted: 0x55617a,
  surface: 0xffffff,
  strip: 0xe3eefb,
  go: 0x2fbf71,
  goIcon: 0x10233f,
  star: 0xffc21a,
  wood: 0xc98f5a,
  danger: 0xf98d85,
  undo: 0xd5e3f5,
  fail: 0xd62828,
  helmet: 0xe0392f,
  torso: 0xffd23f,
  arm: 0xe08a00,
  legs: 0x2b3f73,
  head: 0xffc59b,
  helmetBand: 0xb3261e,
  helmetShine: 0xff9b93,
  hair: 0x6b4326,
  cheek: 0xff9d7d,
  tongue: 0xff7a6b,
  shade: 0x101830,
} as const;

export const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

export const FONT_FAMILY =
  'Nunito, ui-rounded, "SF Pro Rounded", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif';

export const TEXT_SIZE = { label: 18, body: 22, speed: 36, score: 56 } as const;

export const textStyle = (
  size: number,
  colour: number = PALETTE.ink,
  resolution = 1,
): { fontFamily: string; fontSize: number; fontStyle: string; color: string; resolution: number } => ({
  fontFamily: FONT_FAMILY,
  fontSize: size,
  fontStyle: 'bold',
  color: css(colour),
  resolution,
});
