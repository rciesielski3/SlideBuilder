export const TAP_SLOP_PX = 16;

interface ReleasedPointer {
  readonly wasCanceled: boolean;
  getDistance: () => number;
}

export type DragAxis = 'x' | 'y';

/** Which way a finger has set off, in dp; undefined while it may still be a tap. */
export const dragAxis = (dx: number, dy: number): DragAxis | undefined => {
  if (Math.hypot(dx, dy) <= TAP_SLOP_PX) return undefined;
  return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
};

/** The slop is in dp; `zoom` converts the pointer's canvas pixels to dp. */
export const isTap = (pointer: ReleasedPointer, zoom = 1): boolean =>
  !pointer.wasCanceled && pointer.getDistance() * zoom <= TAP_SLOP_PX;
