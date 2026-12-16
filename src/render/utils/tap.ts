export const TAP_SLOP_PX = 16;

interface ReleasedPointer {
  readonly wasCanceled: boolean;
  getDistance: () => number;
}

export const isTap = (pointer: ReleasedPointer): boolean =>
  !pointer.wasCanceled && pointer.getDistance() <= TAP_SLOP_PX;
