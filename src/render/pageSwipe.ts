import type * as Phaser from 'phaser';
import type { Point } from '../core';
import { swipeOffset, swipeStep } from './utils/mapPages';
import { dragAxis, type DragAxis } from './utils/tap';

const SETTLE = { duration: 200, ease: 'Cubic.easeOut' } as const;

type Step = -1 | 0 | 1;

interface Gesture {
  readonly from: Point;
  readonly page: number;
  readonly pages: number;
  readonly width: number;
  dx: number;
  axis?: DragAxis;
}

export interface SwipeHooks {
  /** The offset changed while the page is moving. */
  readonly moved: () => void;
  /** The page has come to rest `step` pages from the one it left. */
  readonly rest: (step: Step) => void;
  readonly reducedMotion: () => boolean;
}

/** The finger and the animation that move a world map page; positions are in dp. */
export class PageSwipe {
  offset = 0;
  private gesture: Gesture | undefined;
  private tween: Phaser.Tweens.Tween | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly hooks: SwipeHooks,
  ) {}

  get sliding(): boolean {
    return this.tween !== undefined;
  }

  get busy(): boolean {
    return this.sliding || this.gesture?.axis === 'x';
  }

  start(from: Point, page: number, pages: number, width: number): void {
    this.gesture = { from, page, pages, width, dx: 0 };
  }

  /** Returns true once per gesture: when it stops being a tap. */
  move({ x, y }: Point): boolean {
    const { gesture } = this;
    if (!gesture) return false;
    const before = gesture.axis;
    gesture.dx = x - gesture.from.x;
    gesture.axis ??= dragAxis(gesture.dx, y - gesture.from.y);
    if (gesture.axis === 'x') this.offset = swipeOffset(gesture.dx, gesture.page, gesture.pages);
    return before !== gesture.axis;
  }

  /** Ends the gesture; true when it was a drag, which then settles and is no tap. */
  release(canceled: boolean): boolean {
    const { gesture } = this;
    this.gesture = undefined;
    if (!gesture?.axis) return false;
    const { dx, page, pages, width, axis } = gesture;
    const step = canceled || axis === 'y' ? 0 : swipeStep(dx, page, pages, width);
    this.slide(step, width);
    return true;
  }

  /** Animates from where the page stands to the neighbour `step` away, or back for 0. */
  slide(step: Step, width: number): void {
    const to = step === 0 ? 0 : -step * width;
    if (this.offset === to || this.hooks.reducedMotion()) {
      this.finish(step);
      return;
    }
    this.tween = this.scene.tweens.addCounter({
      ...SETTLE,
      from: this.offset,
      to,
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        this.offset = tween.getValue() ?? this.offset;
        this.hooks.moved();
      },
      onComplete: () => {
        this.finish(step);
      },
    });
  }

  /** Drops the gesture and the animation where they are; true when there was either. */
  cancel(): boolean {
    const had = this.gesture !== undefined || this.tween !== undefined;
    this.tween?.remove();
    this.tween = undefined;
    this.gesture = undefined;
    this.offset = 0;
    return had;
  }

  private finish(step: Step): void {
    this.tween = undefined;
    this.offset = 0;
    this.hooks.rest(step);
  }
}
