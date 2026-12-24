/** A world that is not built yet and shows on the map as coming soon. */
export interface Teaser {
  readonly id: string;
  readonly theme: string;
}

// the store build shows at most one such world, so this is a single entry and not a list
export const TEASER: Teaser | undefined = { id: 'w3', theme: 'winter' };
