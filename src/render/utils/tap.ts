export const TAP_SLOP_PX = 16;

interface ReleasedPointer {
  readonly wasCanceled: boolean;
  getDistance: () => number;
}

/** The slop is in dp; `zoom` converts the pointer's canvas pixels to dp. */
export const isTap = (pointer: ReleasedPointer, zoom = 1): boolean =>
  !pointer.wasCanceled && pointer.getDistance() * zoom <= TAP_SLOP_PX;
