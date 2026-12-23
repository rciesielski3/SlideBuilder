import type { Point } from '../../core';

/** The tower texture is drawn at this many dp per metre and scaled to the view, so outlines scale with it. */
export const TOWER_REF_SCALE = 32;
export const TOWER_OUTLINE_DP = 2;

/** Tower geometry in metres relative to the first track node; x grows right, y grows up. */
export const TOWER = {
  postWidth: 0.16,
  farWidth: 0.1,
  nearLeftX: -0.6,
  nearRightX: 0,
  farShift: 0.3,
  railRise: 0.4,
  railHeight: 0.1,
  platformLeft: -1,
  platformRight: 0.12,
  platformTop: -0.06,
  platformThickness: 0.22,
  ladderTopX: -0.95,
  ladderGap: 0.2,
  ladderSlope: 0.2,
  rungSpacing: 0.5,
  pad: 0.2,
} as const;

/** Textures grow in steps so a track that dips lower rarely forces a rebuild. */
export const TEXTURE_HEIGHT_STEP_M = 4;

export const textureHeightM = (neededM: number): number =>
  Math.max(1, Math.ceil(neededM / TEXTURE_HEIGHT_STEP_M)) * TEXTURE_HEIGHT_STEP_M;

export interface TowerBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Bounds of a tower whose posts reach `heightM` below the first node. */
export const towerBox = (heightM: number): TowerBox => {
  const left = TOWER.ladderTopX - TOWER.ladderSlope * heightM - TOWER.pad;
  const right = TOWER.nearRightX + TOWER.farShift + TOWER.farWidth / 2 + TOWER.pad;
  const top = TOWER.railRise + TOWER.pad;
  return { left, top, width: right - left, height: top + heightM };
};

export interface TowerPlacement {
  /** World position of the texture's top-left corner. */
  readonly corner: Point;
  readonly scale: number;
  /** Rows of the texture to show, so the posts stop at the ground. */
  readonly cropHeight: number;
}

export const towerPlacement = (
  start: Point,
  groundY: number,
  box: TowerBox,
  viewScale: number,
  texel: number,
  textureHeight: number,
): TowerPlacement => ({
  corner: { x: start.x + box.left, y: start.y + box.top },
  scale: viewScale / (TOWER_REF_SCALE * texel),
  cropHeight: Math.min(textureHeight, Math.ceil((box.top + start.y - groundY) * TOWER_REF_SCALE * texel)),
});
