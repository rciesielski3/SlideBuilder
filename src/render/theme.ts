import type { Theme } from '../content/themes';
import { mix } from './utils/colour';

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
  gaugeSafe: 0xcfe9d9,
  gaugeDanger: 0xf9b9b4,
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
  lockedLevel: 0xc3d3e6,
  lockedWorld: 0xd5dde8,
  lockedLine: 0x6f7f9b,
  lockedBar: 0x8c9ab3,
  starShade: 0xb87900,
  // an earned goal, the next goal on the result and a near score
  goalEarned: 0xfff3c4,
  near: 0xff9d1a,
  full: 0xffd9b8,
  check: 0x17854a,
  tagline: 0x1658a8,
} as const;

// what lies in the rock of a cave
export const CAVE = {
  crystal: 0x4fc3ff,
  crystalShine: 0xe4f7ff,
  glowAlpha: 0.16,
  ore: 0xe8943a,
  oreShine: 0xffe0a3,
  coal: 0x15131f,
  coalShine: 0x57536f,
} as const;

// sizes shared by the drawn UI; dp, like the layout
export const UI = {
  radius: 16,
  outline: 3,
  lip: 6,
  // a pressed button is its own colour darkened by this share and pushed down over its lip
  press: { shade: 0.12, shift: 4 },
  gloss: { alpha: 0.55, inset: 8, top: 5, height: 7 },
  // a disabled button keeps this share of its colours; the rest fades into the bar behind it
  disabledStrength: 0.38,
  dim: 0.55,
  lock: { width: 24, height: 18, shackle: 8, corner: 4, stroke: 4 },
  row: { track: { width: 60, height: 32 }, knob: 12, chevron: 8, stroke: 2.5 },
} as const;

export const CONFETTI_COLOURS = [0xffc21a, 0x2fbf71, 0x1f6fd1, 0xe0392f, 0x7b4fc9] as const;

export const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/** The clamps of a track and the connectors of a striped piece icon. */
export const jointColour = ({ slide, joint }: Pick<Theme, 'slide' | 'joint'>): number =>
  joint ?? mix(slide, PALETTE.surface, 0.55);

export const FONT_FAMILY =
  'Nunito, ui-rounded, "SF Pro Rounded", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif';

export const TEXT_SIZE = { note: 16, label: 18, body: 22, heading: 24, gauge: 30, score: 56 } as const;

// the longest descenders and the Polish ogonek letters, so Phaser measures the line tall enough
export const TEST_STRING = 'gjpy\u0105\u0119|M\u00c9q';
// Phaser truncates the canvas height to whole pixels, which cuts the descender; padding on both sides keeps centred text in place
const VERTICAL_PADDING = 2;

export interface TextStyleSpec {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontStyle: string;
  readonly color: string;
  readonly resolution: number;
  readonly testString: string;
  readonly padding: { readonly top: number; readonly bottom: number };
}

export const textStyle = (size: number, colour: number = PALETTE.ink, resolution = 1): TextStyleSpec => ({
  fontFamily: FONT_FAMILY,
  fontSize: size,
  fontStyle: 'bold',
  color: css(colour),
  resolution,
  testString: TEST_STRING,
  padding: { top: VERTICAL_PADDING, bottom: VERTICAL_PADDING },
});
