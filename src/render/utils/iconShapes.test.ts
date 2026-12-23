import { describe, expect, it } from 'vitest';
import type { Goal } from '../../core';
import {
  CHECK_SHAPE,
  EDIT_SHAPE,
  GOAL_ICON_SCALE,
  GOAL_SHAPES,
  GRID_SHAPE,
  PLAY_SHAPE,
  TRASH_SHAPE,
  UNDO_SHAPE,
  type Shape,
} from './iconShapes';
import { goalPills, hudLayout, type GoalPill } from './layout';

const xs = (shape: Shape): number[] =>
  shape.flatMap((part) => (part.kind === 'dot' ? [part.at.x] : part.points.map((p) => p.x)));

describe('icon shapes', () => {
  it('points the play triangle to the right', () => {
    expect(Math.max(...xs(PLAY_SHAPE))).toBe(23);
    expect(Math.min(...xs(PLAY_SHAPE))).toBe(-14);
  });

  it('bends the undo arrow round to the right and heads it to the left', () => {
    expect(Math.max(...xs(UNDO_SHAPE))).toBeCloseTo(17);
    expect(Math.min(...xs(UNDO_SHAPE))).toBe(-16);
  });

  it('draws the bin as one solid body with a lid and two slats', () => {
    expect(TRASH_SHAPE.filter((part) => part.kind === 'fill')).toHaveLength(1);
    expect(TRASH_SHAPE.filter((part) => part.cutout === true)).toHaveLength(2);
  });

  it('draws Levels as four squares, Fix track as a pencil outline and a met goal as a tick', () => {
    expect(GRID_SHAPE.filter((part) => part.kind === 'fill')).toHaveLength(4);
    expect(EDIT_SHAPE.some((part) => part.kind === 'line' && part.closed === true)).toBe(true);
    const [tick] = CHECK_SHAPE;
    expect(tick?.kind === 'line' && tick.points.length === 3 && tick.closed !== true).toBe(true);
  });
});

const MIN_GAP = 4.5;

describe('goal icon shapes', () => {
  const types = Object.keys(GOAL_SHAPES) as Goal['type'][];

  const extent = (shape: Shape): { halfWidth: number; halfHeight: number } => {
    const reach = shape.flatMap((part) =>
      part.kind === 'dot'
        ? [{ x: Math.abs(part.at.x) + part.radius, y: Math.abs(part.at.y) + part.radius }]
        : part.points.map((p) => ({ x: Math.abs(p.x), y: Math.abs(p.y) })),
    );
    return { halfWidth: Math.max(...reach.map((p) => p.x)), halfHeight: Math.max(...reach.map((p) => p.y)) };
  };

  it('has one icon for each of the six goal types', () => {
    expect(types.sort()).toEqual(['finish', 'landOnFeet', 'maxTime', 'minHops', 'minScore', 'minTopSpeed']);
  });

  it('gives every goal type a different icon', () => {
    expect(new Set(types.map((type) => JSON.stringify(GOAL_SHAPES[type]))).size).toBe(6);
  });

  const right = (shape: Shape): number =>
    Math.max(
      ...shape.flatMap((part) => (part.kind === 'dot' ? [part.at.x + part.radius] : part.points.map((p) => p.x))),
    );

  // the score goal has no icon on its pill, its star is its icon
  const iconed = types.filter((type) => type !== 'minScore');
  const STAR_RADIUS = 11;

  const pillOf = (type: Goal['type']): GoalPill & { readonly icon: NonNullable<GoalPill['icon']> } => {
    const { goals } = hudLayout({ width: 844, height: 390 }, { top: 0, right: 0, bottom: 0, left: 0 });
    const [pill] = goalPills(goals, [{ goal: { type }, chip: '28' }]);
    if (!pill?.icon) throw new Error('no goal pill icon');
    return { ...pill, icon: pill.icon };
  };

  const gap = (type: Goal['type']): number => {
    const pill = pillOf(type);
    return pill.text.x - pill.icon.x - right(GOAL_SHAPES[type]) * GOAL_ICON_SCALE;
  };

  it.each(iconed)('keeps the %s icon between the star of its pill and its number', (type) => {
    const pill = pillOf(type);
    const { halfWidth, halfHeight } = extent(GOAL_SHAPES[type]);
    expect(pill.icon.x - halfWidth * GOAL_ICON_SCALE).toBeGreaterThanOrEqual(pill.star.x + STAR_RADIUS);
    expect(halfHeight * GOAL_ICON_SCALE).toBeLessThanOrEqual(pill.rect.height / 2);
    expect(gap(type)).toBeGreaterThanOrEqual(MIN_GAP);
  });

  it('leaves the hop icon the same gap to its number as the tightest of the other icons, within 1 dp', () => {
    const others = iconed.filter((type) => type !== 'minHops').map(gap);
    expect(Math.abs(gap('minHops') - Math.min(...others))).toBeLessThanOrEqual(1);
  });

  it('draws the figure of landing on your feet as a head, a body and a base', () => {
    const shape = GOAL_SHAPES.landOnFeet;
    expect(shape.filter((part) => part.kind === 'dot')).toHaveLength(1);
    expect(shape.filter((part) => part.kind === 'fill')).toHaveLength(2);
  });

  it('draws the score goal as the outline of a star with ten points, not a filled one', () => {
    const [outline] = GOAL_SHAPES.minScore;
    expect(GOAL_SHAPES.minScore).toHaveLength(1);
    expect(outline?.kind === 'line' && outline.closed === true && outline.points.length === 10).toBe(true);
  });

  it('draws the hop goal as an arc with a dot, the speed goal as a gauge with a needle and the time goal as a stopwatch', () => {
    expect(GOAL_SHAPES.minHops.some((part) => part.kind === 'dot')).toBe(true);
    expect(GOAL_SHAPES.minTopSpeed.some((part) => part.kind === 'dot')).toBe(true);
    expect(GOAL_SHAPES.minTopSpeed.filter((part) => part.kind === 'line')).toHaveLength(2);
    expect(GOAL_SHAPES.maxTime.filter((part) => part.kind === 'line' && part.closed === true)).toHaveLength(1);
    expect(GOAL_SHAPES.maxTime.filter((part) => part.kind === 'line')).toHaveLength(4);
  });
});
