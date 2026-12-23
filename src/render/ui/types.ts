import type { Point } from '../../core';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';

export interface TextSpec {
  readonly text: string;
  readonly size: number;
  readonly colour: number;
  readonly at: Point;
  readonly originX: 0 | 0.5 | 1;
  // the area the text has to stay inside with room to spare
  readonly box: Rect;
  readonly maxLines: number;
  readonly wrapWidth?: number;
}

export type IconSpec =
  | { readonly kind: 'star'; readonly at: Point; readonly filled: boolean }
  | { readonly kind: 'switch'; readonly at: Point; readonly on: boolean }
  | { readonly kind: 'lock' | 'gear' | 'back' | 'chevron'; readonly at: Point };

export type ItemLook = 'button' | 'card' | 'locked' | 'soon' | 'selected' | 'row';

export interface MenuItem {
  readonly id: string;
  readonly rect: Rect;
  readonly look: ItemLook;
  readonly event?: MenuEvent;
  readonly stars?: number;
  readonly missing?: number;
  // share of the stars collected, drawn as a bar along the bottom of a world card
  readonly bar?: { readonly rect: Rect; readonly fraction: number };
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
}

export interface MenuLayer {
  readonly card?: Rect;
  readonly items: readonly MenuItem[];
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
}

export interface MenuView {
  readonly base: MenuLayer;
  readonly overlay?: MenuLayer;
}
