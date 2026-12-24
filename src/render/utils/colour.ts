const channel = (a: number, b: number, t: number, shift: number): number =>
  Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);

/** Linear blend of two 0xrrggbb colours; t = 0 gives a, t = 1 gives b. */
export const mix = (a: number, b: number, t: number): number =>
  (channel(a, b, t, 16) << 16) | (channel(a, b, t, 8) << 8) | channel(a, b, t, 0);

export const darken = (colour: number, amount: number): number => mix(colour, 0, amount);

/** Replaces every RGBA pixel by its luma, weighted as the canvas 'saturation' blend does; alpha stays. */
export const greyscale = (data: Uint8ClampedArray): void => {
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.3 * (data[i] ?? 0) + 0.59 * (data[i + 1] ?? 0) + 0.11 * (data[i + 2] ?? 0);
    data.fill(luma, i, i + 3);
  }
};
