import { describe, expect, it } from 'vitest';
import { DISMOUNT_MAX_SPEED } from '../../core';
import { PALETTE } from '../theme';
import { GAUGE_MAX_KMH, GAUGE_RED_KMH, GAUGE_WARN_KMH, gaugeAngle, gaugeColour } from './gauge';

const degrees = (kmh: number): number => (gaugeAngle(kmh) * 180) / Math.PI;

describe('gaugeAngle', () => {
  it('sweeps 240 degrees from -210 degrees at zero to 30 degrees at 60 km/h', () => {
    expect(degrees(0)).toBeCloseTo(-210);
    expect(degrees(30)).toBeCloseTo(-90);
    expect(degrees(GAUGE_MAX_KMH)).toBeCloseTo(30);
  });

  it('stops at the ends of the scale', () => {
    expect(degrees(-5)).toBeCloseTo(-210);
    expect(degrees(150)).toBeCloseTo(30);
  });
});

describe('gaugeColour', () => {
  it('starts the red zone at the dismount limit of the core', () => {
    expect(GAUGE_RED_KMH).toBe(Math.round(DISMOUNT_MAX_SPEED * 3.6));
    expect(GAUGE_RED_KMH).toBe(36);
  });

  it('is green below 30 km/h, orange from 30 and red from the dismount limit', () => {
    expect([0, 29, GAUGE_WARN_KMH, GAUGE_RED_KMH - 1, GAUGE_RED_KMH, 60].map(gaugeColour)).toEqual([
      PALETTE.go,
      PALETTE.go,
      PALETTE.track,
      PALETTE.track,
      PALETTE.fail,
      PALETTE.fail,
    ]);
  });
});
