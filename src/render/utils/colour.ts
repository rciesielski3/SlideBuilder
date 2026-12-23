const channel = (a: number, b: number, t: number, shift: number): number =>
  Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);

/** Linear blend of two 0xrrggbb colours; t = 0 gives a, t = 1 gives b. */
export const mix = (a: number, b: number, t: number): number =>
  (channel(a, b, t, 16) << 16) | (channel(a, b, t, 8) << 8) | channel(a, b, t, 0);

export const darken = (colour: number, amount: number): number => mix(colour, 0, amount);
