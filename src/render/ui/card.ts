import type { MenuItem } from './types';

export type CardState = 'available' | 'locked' | 'soon' | 'selected';

const LOOKS = { available: 'card', locked: 'locked', soon: 'soon', selected: 'selected' } as const;

type CardParts = Omit<MenuItem, 'look'> & { readonly state: CardState };

// a card that is only a teaser cannot be tapped; a locked one can, to say what it needs
export const cardItem = ({ state, event, ...parts }: CardParts): MenuItem => ({
  ...parts,
  look: LOOKS[state],
  ...(state !== 'soon' && event && { event }),
});
