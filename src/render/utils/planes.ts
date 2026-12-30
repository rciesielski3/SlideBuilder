import type { SkyArch, SunAt } from '../../content/themes';
import type { Size } from './view';

export type PlaneId = 'clouds' | 'highClouds' | 'farHills' | 'nearHills' | 'fence' | 'stage';

export interface PlaneSpec {
  readonly id: PlaneId;
  /** Share of the camera's horizontal shift the plane follows; 1 is locked to the world. */
  readonly factor: number;
  /** Width of one seamless tile, in dp. */
  readonly periodDp: number;
  readonly heightDp: number;
  /** How far the band's top edge sits above the horizon, in dp. */
  readonly aboveDp: number;
  /** Share of the device pixel ratio the texture is drawn at; lower is cheaper. */
  readonly quality: number;
  /** Set on a band that hangs in the sky instead of at the horizon: the share of the horizon's drop below the screen it follows. */
  readonly rise?: number;
}

// Drop entries or lower `quality` to buy frame time.
export const PLANES: readonly PlaneSpec[] = [
  { id: 'clouds', factor: 0.03, periodDp: 640, heightDp: 300, aboveDp: 300, quality: 0.5 },
  { id: 'highClouds', factor: 0.3, periodDp: 640, heightDp: 240, aboveDp: 240, quality: 0.5, rise: 0.35 },
  { id: 'farHills', factor: 0.12, periodDp: 720, heightDp: 150, aboveDp: 150, quality: 0.5 },
  { id: 'nearHills', factor: 0.3, periodDp: 560, heightDp: 110, aboveDp: 110, quality: 0.5 },
  { id: 'fence', factor: 0.6, periodDp: 480, heightDp: 100, aboveDp: 100, quality: 0.75 },
  { id: 'stage', factor: 1, periodDp: 64, heightDp: 76, aboveDp: 14, quality: 1 },
];

/** The roof of a cave hangs from the top of the screen and drifts as slowly as the far rock. */
// `tuckDp` hides its top edge, where a repeated tile bleeds its transparent bottom row in
export const CEILING = { periodDp: 640, heightDp: 44, tuckDp: 2, factor: 0.12, quality: 0.75 } as const;

/** The strip of finds in the ground: its top lies `dropDp` under the horizon and it is locked to the world. */
export const LODE = { periodDp: 480, heightDp: 34, dropDp: 5, factor: 1, quality: 1 } as const;

/** Where the sun stands across the screen, as a share of its width. */
const SUN_X = 0.78;
const SUN_KNEE_DP = 40;

// a plain min would make the sun start moving abruptly; this one eases in within `knee` of the crossing
const softMin = (a: number, b: number, knee: number): number => {
  const h = Math.max(knee - Math.abs(a - b), 0) / knee;
  return Math.min(a, b) - (h * h * knee) / 4;
};

/** A sun anchored to the horizon is held just inside the bottom edge until the horizon comes into view. */
export const sunCentre = (
  { anchor, offset, size }: SunAt,
  screen: Size,
  horizonY: number,
): { x: number; y: number } => ({
  x: screen.width * SUN_X,
  y: anchor === 'top' ? offset : softMin(horizonY - offset, screen.height - size / 2, SUN_KNEE_DP),
});

/** Each end of the sky arch stands this far above the arch's centre, as an angle. */
export const ARCH_END = 0.08 * Math.PI;
// how far a cloud at an end of the arch may reach sideways and down from its anchor
const ARCH_CLOUD = { lift: 4, side: 70, below: 30 } as const;

export interface ArchFrame {
  readonly width: number;
  readonly height: number;
  /** The centre of the arch within the frame. */
  readonly centre: { readonly x: number; readonly y: number };
  /** Where the clouds over the two ends stand. */
  readonly ends: readonly { readonly x: number; readonly y: number }[];
}

/** The box of an arch of `bands` stripes together with the clouds at its ends, in dp. */
export const archFrame = ({ radius, band }: SkyArch, bands: number): ArchFrame => {
  const middle = radius - (band * (bands - 1)) / 2;
  const x = Math.cos(ARCH_END) * middle;
  const y = -Math.sin(ARCH_END) * middle - ARCH_CLOUD.lift;
  const halfWidth = Math.max(radius + band / 2, x + ARCH_CLOUD.side);
  // the stroke is a little wider than a band
  const top = radius + band / 2 + 1;
  return {
    width: halfWidth * 2,
    height: top + Math.max(0, y + ARCH_CLOUD.below),
    centre: { x: halfWidth, y: top },
    ends: [-x, x].map((dx) => ({ x: halfWidth + dx, y: top + y })),
  };
};

export const MAX_TEXTURE_PIXELS = 1_000_000;

/** Texture pixels per dp: the wanted share of the device ratio, lowered until the texture fits the cap. */
export const texelRatio = (ratio: number, quality: number, size: Size, cap = MAX_TEXTURE_PIXELS): number =>
  Math.min(ratio * quality, Math.sqrt(cap / Math.max(1, size.width * size.height)));

export const textureSize = (size: Size, texel: number): Size => ({
  width: Math.max(1, Math.ceil(size.width * texel)),
  height: Math.max(1, Math.ceil(size.height * texel)),
});

/** dp per texture pixel on each axis; the rounded-up texture is stretched back to exactly its dp size. */
export const tileScale = (size: Size, texture: Size): { x: number; y: number } => ({
  x: size.width / texture.width,
  y: size.height / texture.height,
});

const wrap = (value: number, period: number): number => ((value % period) + period) % period;

/** tilePositionX in texture pixels for a plane that follows the camera by `factor`. */
export const tileOffset = (anchorX: number, factor: number, dpPerPixel: number, texture: Size): number =>
  wrap(-(anchorX * factor) / dpPerPixel, texture.width);

export const planeTop = (spec: PlaneSpec, horizonY: number): number => horizonY - spec.aboveDp;

/**
 * Top of a sky band that only shows once the horizon has dropped below the screen: its bottom edge meets the top of the
 * screen at that moment, then it sinks by `rise` of the horizon's further drop. Views with the horizon on screen never see it.
 */
export const skyTop = (spec: PlaneSpec, horizonY: number, screenHeight: number): number =>
  (horizonY - screenHeight) * (spec.rise ?? 0) - spec.heightDp;

export const skyVisible = (spec: PlaneSpec, top: number, screenHeight: number): boolean =>
  top < screenHeight && top + spec.heightDp > 0;

/** Rounds a dp coordinate to a whole physical pixel so band edges never straddle two rows. */
export const snap = (dp: number, ratio: number): number => Math.round(dp * ratio) / ratio;
