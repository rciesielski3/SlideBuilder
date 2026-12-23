import type { Size } from './view';

export type PlaneId = 'clouds' | 'farHills' | 'nearHills' | 'fence' | 'stage';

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
}

// Drop entries or lower `quality` to buy frame time.
export const PLANES: readonly PlaneSpec[] = [
  { id: 'clouds', factor: 0.03, periodDp: 640, heightDp: 300, aboveDp: 300, quality: 0.5 },
  { id: 'farHills', factor: 0.12, periodDp: 720, heightDp: 150, aboveDp: 150, quality: 0.5 },
  { id: 'nearHills', factor: 0.3, periodDp: 560, heightDp: 110, aboveDp: 110, quality: 0.5 },
  { id: 'fence', factor: 0.6, periodDp: 480, heightDp: 100, aboveDp: 100, quality: 0.75 },
  { id: 'stage', factor: 1, periodDp: 64, heightDp: 76, aboveDp: 14, quality: 1 },
];

/** The sun's centre: a share of the screen width across, dp from the top; its size in dp. */
export const SUN = { x: 0.78, y: 100, size: 80 } as const;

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

/** Rounds a dp coordinate to a whole physical pixel so band edges never straddle two rows. */
export const snap = (dp: number, ratio: number): number => Math.round(dp * ratio) / ratio;
