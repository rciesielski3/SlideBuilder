import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, type Look } from '../../core';
import { SKINS } from '../../content/skins';
import { lookPictures, riderArt, type Art } from '../riderArt';
import { PALETTE, css } from '../theme';
import { farArmMirrored, PART_BOUNDS, RAISED_ARM_ANGLE, type Parts } from '../utils/riderPose';
import { paintedSpots, recordPaint, type Spot } from './recordingContext';
import { TOPS } from './tops';

const tops = SKINS.filter((skin) => skin.slot === 'top').map((skin) => skin.id);
const wearing = (top: string): Look => ({ ...DEFAULT_LOOK, top });
const SKIN = css(PALETTE.head);
const INK = css(PALETTE.ink);

type Op = ReturnType<typeof recordPaint>[number];

const isSkin = ([op, , style]: Op): boolean => style.startsWith(`${op} ${SKIN}`);
const hands = (art: Art): readonly Op[] => recordPaint(art.paint).filter((o) => o[0] === 'fill' && isSkin(o));

// what one drawing operation covers
const spotsOf = ([, path]: Op): readonly Spot[] =>
  paintedSpots((ctx) => {
    ctx.fill(new Path2D(path));
  });

const span = (spots: readonly Spot[], axis: 'x' | 'y'): [number, number] => [
  Math.min(...spots.map((s) => s[axis])),
  Math.max(...spots.map((s) => s[axis])),
];

const middle = ([low, high]: [number, number]): number => (low + high) / 2;

describe.each(tops)('the hands in %s', (top) => {
  const look = wearing(top);
  const { arm, standing } = riderArt(look);
  const pictures = lookPictures(look);

  it('are one on each arm of every picture, the face aside', () => {
    expect(hands(arm)).toHaveLength(1);
    expect(hands(pictures.top)).toHaveLength(2);
    // a face is skin too, painted as an ellipse
    for (const art of [standing, pictures.relaxed]) {
      expect(hands(art).filter(([, path]) => !path.startsWith('E'))).toHaveLength(2);
    }
  });

  it('are mittens: longer than wide, with a thumb to the front of a hanging arm', () => {
    const [hand] = hands(arm);
    if (!hand) throw new Error('no hand');
    const spots = spotsOf(hand);
    const [left, right] = span(spots, 'x');
    const [upper, lower] = span(spots, 'y');
    expect(lower - upper).toBeGreaterThan(right - left - 8);
    expect(middle([upper, lower])).toBeCloseTo(56, -1);
    expect(right).toBeGreaterThan(-left + 3);
  });

  it('are mirrored, with both thumbs towards the body', () => {
    for (const art of [standing, pictures.top]) {
      const [a, b] = hands(art).filter(([, path]) => !path.startsWith('E'));
      if (!a || !b) throw new Error('not two hands');
      const other = spotsOf(b);
      // to the hundredth the paths are written in
      spotsOf(a).forEach(({ x, y }, i) => {
        expect(other[i]?.x).toBeCloseTo(-x, 1);
        expect(other[i]?.y).toBeCloseTo(y, 1);
      });
    }
  });

  it('have both thumbs towards the body in every picture of the whole rider', () => {
    const across = ([, path]: Op): number => middle(span(spotsOf(['fill', path, '']), 'x'));
    for (const art of [standing, pictures.top, pictures.relaxed]) {
      const skin = hands(art).filter(([, path]) => !path.startsWith('E'));
      const creases = recordPaint(art.paint).filter(([, path]) => /^M -?[\d.]+ -?[\d.]+ Q(?: -?[\d.]+){4}$/.test(path));
      expect(creases).toHaveLength(2);
      skin.forEach((hand, i) => {
        const crease = creases[i];
        if (!crease) throw new Error('a hand without a thumb');
        expect(Math.abs(across(crease))).toBeLessThan(Math.abs(across(hand)) - 3);
      });
    }
  });

  it('keep their shape and turn when the raised side arm becomes the standing figure', () => {
    const [side] = hands(arm);
    const raised = hands(standing).filter(([, path]) => !path.startsWith('E'));
    if (!side || raised.length !== 2) throw new Error('no hands');
    for (const hand of raised) {
      const spots = spotsOf(hand);
      // the far arm is mirrored by then, so both thumbs are on the inner side
      const m = middle(span(spots, 'x')) < 0 ? -1 : 1;
      const turn = -m * RAISED_ARM_ANGLE;
      spotsOf(side).forEach(({ x, y }, i) => {
        const [across, below] = [m * x, y - 56];
        expect(spots[i]?.x).toBeCloseTo(137 * m + across * Math.cos(turn) - below * Math.sin(turn), 0);
        expect(spots[i]?.y).toBeCloseTo(12 + across * Math.sin(turn) + below * Math.cos(turn), 0);
      });
    }
  });

  it('flow out of the sleeve or forearm with no ring round the wrist', () => {
    const ops = recordPaint(arm.paint);
    const firstSkin = ops.findIndex(isSkin);
    const inked = ops.findLastIndex(([op, , style]) => op === 'stroke' && style.startsWith(`stroke ${INK} 42`));
    const rim = ops.findLastIndex(([op, , style]) => op === 'stroke' && style.startsWith(`stroke ${INK} 20 `));
    // the hand's ink lies under all the skin, so the skin of the limb and the hand run into each other
    expect(rim).toBeGreaterThan(-1);
    expect(rim).toBeLessThan(firstSkin);
    expect(inked).toBeLessThan(firstSkin);
    expect(TOPS[top]).toBeDefined();
  });

  it('have the outline of the forearm and the sleeve, on raised and hanging arms', () => {
    // how far the ink of a limb shows on each side of what is painted over it
    const rim = (ink: number, over: number): number => (ink - over) / 2;
    const inks = (art: Art): number[] =>
      recordPaint(art.paint)
        .filter(([op, path, style]) => op === 'stroke' && style.startsWith(`stroke ${INK} `) && /Q .* Z$/.test(path))
        .map(([, , style]) => Number(style.split(' ')[2]));
    for (const art of [arm, standing, pictures.relaxed, pictures.top]) {
      const hand = inks(art);
      expect(hand).toHaveLength(art === arm ? 1 : 2);
      for (const width of hand) {
        expect(width / 2).toBe(rim(42, 22));
        expect(Math.abs(width / 2 - rim(58, 37))).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('reach as far as the ground lift and the landing count on', () => {
    const spots = paintedSpots(arm.paint);
    const lowest = Math.max(...spots.map(({ y, r }) => y + r));
    expect(lowest).toBeGreaterThan(PART_BOUNDS.arm.bottom - 1);
    expect(lowest).toBeLessThanOrEqual(PART_BOUNDS.arm.bottom);
    expect(Math.max(...spots.map(({ x, r }) => Math.abs(x) + r))).toBeLessThanOrEqual(PART_BOUNDS.arm.right);
  });

  it('are not cut off by the picture they are in', () => {
    for (const art of [arm, standing, pictures.top, pictures.relaxed]) {
      for (const { x, y, r } of paintedSpots(art.paint)) {
        expect(x - r).toBeGreaterThanOrEqual(art.left);
        expect(x + r).toBeLessThanOrEqual(art.left + art.width);
        expect(y - r).toBeGreaterThanOrEqual(art.top);
        expect(y + r).toBeLessThanOrEqual(art.top + art.height);
      }
    }
  });
});

describe('the far arm', () => {
  const parts = (torso: number, arm2: number): Parts => {
    const at = { x: 0, y: 0 };
    const pose = { ...at, angle: 0 };
    return { torso: { ...at, angle: torso }, arm2: { ...at, angle: arm2 }, arm: pose, leg: pose, head: pose };
  };

  it('is mirrored while it reaches behind the body, so that its thumb stays up', () => {
    expect(farArmMirrored(parts(0, -1.4))).toBe(true);
    expect(farArmMirrored(parts(0, -2.5))).toBe(true);
    expect(farArmMirrored(parts(0.4, 0.2))).toBe(true);
  });

  it('is not while it reaches forward or up, over the head included', () => {
    expect(farArmMirrored(parts(0, 1.2))).toBe(false);
    expect(farArmMirrored(parts(0, 3.4))).toBe(false);
    expect(farArmMirrored(parts(6.3, 7.5))).toBe(false);
  });
});
