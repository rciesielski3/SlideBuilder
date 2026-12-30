import themesJson from './themes.json';

const CLOUD_KINDS = ['puffy', 'flat', 'none'] as const;
const HORIZON_KINDS = ['hills', 'lake', 'mountains', 'cloudbanks', 'cavern'] as const;
const BARRIER_KINDS = ['picket', 'hedge', 'snowfence', 'cloudbank', 'boulders'] as const;
const FLOOR_KINDS = ['clouds', 'rock'] as const;
const CEILING_KINDS = ['rock'] as const;
const LODE_KINDS = ['crystals'] as const;
const HANDRAIL_KINDS = ['loops'] as const;
const TREE_KINDS = ['round', 'pine', 'poplar'] as const;
const PROP_KINDS = ['lamp', 'bench', 'snowman', 'sled'] as const;
const SUN_ANCHORS = ['top', 'horizon'] as const;

export type CloudKind = (typeof CLOUD_KINDS)[number];
export type HorizonKind = (typeof HORIZON_KINDS)[number];
export type BarrierKind = (typeof BARRIER_KINDS)[number];
export type FloorKind = (typeof FLOOR_KINDS)[number];
export type HandrailKind = (typeof HANDRAIL_KINDS)[number];
export type CeilingKind = (typeof CEILING_KINDS)[number];
export type LodeKind = (typeof LODE_KINDS)[number];
export type TreeKind = (typeof TREE_KINDS)[number];
export type PropKind = (typeof PROP_KINDS)[number];

/** `at` is a share of the tile width. */
export interface TreeSpot {
  readonly kind: TreeKind;
  readonly at: number;
  readonly scale: number;
  readonly foliage: number;
  /** Strength of the light patch on a round crown, 0 to 1. */
  readonly shine: number;
}

export interface PropSpot {
  readonly kind: PropKind;
  readonly at: number;
}

/** The sun's centre lies `offset` dp below the top of the screen or above the horizon; `size` in dp. */
export interface SunAt {
  readonly anchor: (typeof SUN_ANCHORS)[number];
  readonly offset: number;
  readonly size: number;
}

/** A faint arch of the stripes round a point `below` dp under the sun's centre; `radius` and `band` in dp. */
export interface SkyArch {
  readonly radius: number;
  readonly band: number;
  readonly alpha: number;
  readonly below: number;
}

/** A single rail in the `slide` colour with sleepers under it and a buffer at its far end. */
export interface Rail {
  readonly sleeper: number;
  readonly buffer: number;
}

/** A cart on the rail that carries the rider; the colours of its boards. */
export interface Cart {
  readonly body: number;
  readonly plank: number;
  readonly strap: number;
}

export interface Theme {
  readonly sky: number;
  readonly hills: number;
  readonly ground: number;
  readonly slide: number;
  readonly post: number;
  readonly sun: number;
  readonly pit: number;
  readonly clouds: CloudKind;
  readonly horizon: HorizonKind;
  readonly barrier: BarrierKind;
  readonly trees: readonly TreeSpot[];
  readonly props: readonly PropSpot[];
  readonly sunAt: SunAt;
  readonly snow: boolean;
  /** Colours of the track from top to bottom, in place of `slide`. */
  readonly stripes?: readonly number[];
  /** Width of the near wall in dp; it grows down from the ride line. */
  readonly trackWidth?: number;
  readonly farWall?: number;
  /** The clamps between pieces. */
  readonly joint?: number;
  /** Width of the clamps in dp when the view is so far out that the usual ones would crowd the track. */
  readonly narrowJoint?: number;
  readonly rung?: number;
  readonly deck?: number;
  readonly handrail?: HandrailKind;
  /** The ground under the horizon line, in place of the band of hills above it. */
  readonly floor?: FloorKind;
  readonly skyArch?: SkyArch;
  /** A roof across the top of the screen; no sun shines under it. */
  readonly ceiling?: CeilingKind;
  /** Muted finds set in the ground just under the horizon, where no goal pill or finish flag can stand before them. */
  readonly lode?: LodeKind;
  /** Peak opacity of a warm light in the colour of `sun`, behind the middle of the track. */
  readonly glow?: number;
  /** A rail in place of the slide's two walls. */
  readonly rail?: Rail;
  /** Needs a rail. */
  readonly cart?: Cart;
}

const HEX = /^#[0-9a-f]{6}$/i;

const colour = (id: string, field: string, value: unknown): number => {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error(`theme ${id}: ${field} must be #rrggbb`);
  return Number.parseInt(value.slice(1), 16);
};

const record = (id: string, value: unknown): Readonly<Record<string, unknown>> => {
  if (typeof value !== 'object' || value === null) throw new Error(`theme ${id}: must be an object`);
  return Object.fromEntries(Object.entries(value));
};

const oneOf = <T extends string>(id: string, field: string, kinds: readonly T[], value: unknown): T => {
  const kind = kinds.find((k) => k === value);
  if (kind === undefined) throw new Error(`theme ${id}: ${field} must be one of ${kinds.join(', ')}`);
  return kind;
};

const within = (id: string, field: string, value: unknown, max: number): number => {
  if (typeof value !== 'number' || !(value >= 0 && value <= max))
    throw new Error(`theme ${id}: ${field} must be a number from 0 to ${String(max)}`);
  return value;
};

const positive = (id: string, field: string, value: unknown, max: number): number => {
  const n = within(id, field, value, max);
  if (n === 0) throw new Error(`theme ${id}: ${field} must be above 0`);
  return n;
};

const list = (id: string, field: string, value: unknown): Readonly<Record<string, unknown>>[] => {
  if (!Array.isArray(value)) throw new Error(`theme ${id}: ${field} must be a list`);
  return value.map((item: unknown) => record(id, item));
};

const MAX_SCALE = 2;
const MAX_SUN_DP = 1000;
// the near wall and its outline have to stay inside the padding of the track image
const MAX_TRACK_WIDTH = 14;
const MAX_NARROW_JOINT = 3;

const colours = (id: string, field: string, value: unknown): number[] => {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`theme ${id}: ${field} must be a list of colours`);
  return value.map((item: unknown) => colour(id, field, item));
};

const skyArch = (id: string, value: unknown): SkyArch => {
  const o = record(id, value);
  return {
    radius: positive(id, 'arch radius', o.radius, MAX_SUN_DP),
    band: positive(id, 'arch band', o.band, MAX_SUN_DP),
    alpha: positive(id, 'arch alpha', o.alpha, 1),
    below: within(id, 'arch below', o.below, MAX_SUN_DP),
  };
};

const rail = (id: string, value: unknown): Rail => {
  const o = record(id, value);
  return { sleeper: colour(id, 'rail sleeper', o.sleeper), buffer: colour(id, 'rail buffer', o.buffer) };
};

const cart = (id: string, value: unknown): Cart => {
  const o = record(id, value);
  return {
    body: colour(id, 'cart body', o.body),
    plank: colour(id, 'cart plank', o.plank),
    strap: colour(id, 'cart strap', o.strap),
  };
};

export const parseTheme = (id: string, json: unknown): Theme => {
  const o = record(id, json);
  const { snow } = o;
  if (typeof snow !== 'boolean') throw new Error(`theme ${id}: snow must be a boolean`);
  const c = (field: string): number => colour(id, field, o[field]);
  const sunAt = record(id, o.sunAt);
  if (o.skyArch !== undefined && o.stripes === undefined) throw new Error(`theme ${id}: skyArch needs stripes`);
  if (o.rail !== undefined && o.stripes !== undefined) throw new Error(`theme ${id}: rail cannot have stripes`);
  if (o.cart !== undefined && o.rail === undefined) throw new Error(`theme ${id}: cart needs a rail`);
  return {
    sky: c('sky'),
    hills: c('hills'),
    ground: c('ground'),
    slide: c('slide'),
    post: c('post'),
    sun: c('sun'),
    pit: c('pit'),
    clouds: oneOf(id, 'clouds', CLOUD_KINDS, o.clouds),
    horizon: oneOf(id, 'horizon', HORIZON_KINDS, o.horizon),
    barrier: oneOf(id, 'barrier', BARRIER_KINDS, o.barrier),
    trees: list(id, 'trees', o.trees).map((tree) => ({
      kind: oneOf(id, 'tree kind', TREE_KINDS, tree.kind),
      at: within(id, 'tree at', tree.at, 1),
      scale: within(id, 'tree scale', tree.scale, MAX_SCALE),
      foliage: colour(id, 'tree foliage', tree.foliage),
      shine: tree.shine === undefined ? 1 : within(id, 'tree shine', tree.shine, 1),
    })),
    props: list(id, 'props', o.props).map((prop) => ({
      kind: oneOf(id, 'prop kind', PROP_KINDS, prop.kind),
      at: within(id, 'prop at', prop.at, 1),
    })),
    sunAt: {
      anchor: oneOf(id, 'sun anchor', SUN_ANCHORS, sunAt.anchor),
      offset: within(id, 'sun offset', sunAt.offset, MAX_SUN_DP),
      size: positive(id, 'sun size', sunAt.size, MAX_SUN_DP),
    },
    snow,
    ...(o.stripes !== undefined && { stripes: colours(id, 'stripes', o.stripes) }),
    ...(o.trackWidth !== undefined && { trackWidth: positive(id, 'trackWidth', o.trackWidth, MAX_TRACK_WIDTH) }),
    ...(o.farWall !== undefined && { farWall: c('farWall') }),
    ...(o.joint !== undefined && { joint: c('joint') }),
    ...(o.narrowJoint !== undefined && {
      narrowJoint: positive(id, 'narrowJoint', o.narrowJoint, MAX_NARROW_JOINT),
    }),
    ...(o.rung !== undefined && { rung: c('rung') }),
    ...(o.deck !== undefined && { deck: c('deck') }),
    ...(o.handrail !== undefined && { handrail: oneOf(id, 'handrail', HANDRAIL_KINDS, o.handrail) }),
    ...(o.floor !== undefined && { floor: oneOf(id, 'floor', FLOOR_KINDS, o.floor) }),
    ...(o.skyArch !== undefined && { skyArch: skyArch(id, o.skyArch) }),
    ...(o.ceiling !== undefined && { ceiling: oneOf(id, 'ceiling', CEILING_KINDS, o.ceiling) }),
    ...(o.rail !== undefined && { rail: rail(id, o.rail) }),
    ...(o.cart !== undefined && { cart: cart(id, o.cart) }),
    ...(o.lode !== undefined && { lode: oneOf(id, 'lode', LODE_KINDS, o.lode) }),
    ...(o.glow !== undefined && { glow: positive(id, 'glow', o.glow, 1) }),
  };
};

export const parseThemes = (json: unknown): ReadonlyMap<string, Theme> =>
  new Map(Object.entries(record('file', json)).map(([id, value]) => [id, parseTheme(id, value)]));

const THEMES = parseThemes(themesJson);

export const themeOf = (id: string): Theme => {
  const theme = THEMES.get(id);
  if (!theme) throw new Error(`unknown theme ${id}`);
  return theme;
};
