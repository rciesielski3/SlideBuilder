import type { Look, Point } from '../../core';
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
  /** How the lines of a wrapped text stand to each other; centred unless said otherwise. */
  readonly align?: 'left';
  /** A sticker outline in ink, with a solid drop of `shadow` dp under it. */
  readonly outline?: { readonly width: number; readonly shadow: number };
  readonly angle?: number;
}

export type IconSpec =
  | { readonly kind: 'star'; readonly at: Point; readonly filled: boolean; readonly radius: number }
  | { readonly kind: 'pageDot'; readonly at: Point; readonly current: boolean }
  | { readonly kind: 'gift'; readonly at: Point; readonly size: number }
  | { readonly kind: 'switch'; readonly at: Point; readonly on: boolean }
  | { readonly kind: 'key'; readonly at: Point; readonly scale?: number }
  | { readonly kind: 'lock'; readonly at: Point; readonly disc?: boolean; readonly scale?: number }
  | {
      readonly kind: 'swatch';
      readonly at: Point;
      readonly colour: number;
      readonly radius: number;
      readonly ring: number;
      readonly chosen: boolean;
      readonly faded: boolean;
    }
  | {
      readonly kind:
        'back' | 'forward' | 'chevron' | 'play' | 'dot' | 'gear' | 'check' | 'shirt' | 'worn' | 'erase' | 'close';
      readonly at: Point;
    };

export type ItemLook =
  | 'button'
  | 'card'
  | 'locked'
  | 'soon'
  | 'selected'
  | 'row'
  | 'pill'
  | 'danger'
  | 'faded'
  | 'off'
  | 'segment'
  | 'round'
  | 'chosen'
  | 'worn'
  | 'bare'
  | 'disc';

/** A baked picture of a world's slide, drawn inside a world card. */
export interface PreviewSpec {
  readonly rect: Rect;
  readonly theme: string;
  readonly muted: boolean;
  readonly rider: boolean;
}

/** A baked picture of the rider or of one thing he wears, drawn inside an item of the Look screen. */
export interface PictureSpec {
  readonly rect: Rect;
  /** `scene` is the whole rider on the grass; the others are the one slot a card shows. */
  readonly kind: 'scene' | 'head' | 'hair' | 'top';
  readonly look: Look;
  readonly muted: boolean;
}

export interface MenuItem {
  readonly id: string;
  readonly rect: Rect;
  readonly look: ItemLook;
  readonly event?: MenuEvent;
  readonly stars?: number;
  readonly missing?: number;
  // share of the stars collected, drawn as a bar along the bottom of a world card
  readonly bar?: { readonly rect: Rect; readonly fraction: number };
  readonly preview?: PreviewSpec;
  readonly picture?: PictureSpec;
  /** Where the app icon stands inside the item. */
  readonly appIcon?: Rect;
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
}

export interface MenuLayer {
  readonly items: readonly MenuItem[];
  readonly texts: readonly TextSpec[];
  readonly icons: readonly IconSpec[];
  /** Lightens the backdrop behind busy cards. */
  readonly wash?: boolean;
  /** A dialog dims the screen and stands on this card. */
  readonly dialog?: Rect;
}

/** What the backdrop shows behind a screen: the showcase slide on home, only the planes elsewhere. */
export interface MenuScenery {
  readonly theme: string;
  readonly showcase: boolean;
}

export interface MenuView {
  readonly base: MenuLayer;
  /** Lies over the base and takes every tap while it is open. */
  readonly dialog?: MenuLayer;
  /** Room for a long text, which the scene shows in an HTML element. */
  readonly page?: Rect;
  readonly scenery?: MenuScenery;
}
