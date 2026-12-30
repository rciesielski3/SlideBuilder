import { DISMOUNT_MAX_SPEED } from '../../core';
import { PALETTE } from '../theme';
import { toKmh } from '../../core/utils/speed';

export const GAUGE = { radius: 52, arcRadius: 40, arcWidth: 10, outline: 3, labelOffset: 25 } as const;
export const GAUGE_MAX_KMH = 60;
export const GAUGE_WARN_KMH = 30;
// the dismount limit in core, so the red zone starts where a landing stops being safe
export const GAUGE_RED_KMH = toKmh(DISMOUNT_MAX_SPEED);

const START_DEGREES = -210;
const SWEEP_DEGREES = 240;

/** How far along the dial a speed is, 0 to 1; the scale ends at the maximum. */
export const gaugeShare = (kmh: number): number => Math.min(GAUGE_MAX_KMH, Math.max(0, kmh)) / GAUGE_MAX_KMH;

/** Canvas angle, in radians, of a speed on the dial. */
export const gaugeAngle = (kmh: number): number => ((START_DEGREES + gaugeShare(kmh) * SWEEP_DEGREES) * Math.PI) / 180;

export const gaugeColour = (kmh: number): number => {
  if (kmh >= GAUGE_RED_KMH) return PALETTE.fail;
  return kmh >= GAUGE_WARN_KMH ? PALETTE.track : PALETTE.go;
};
