import type { Paint } from './paintBackdrop';
import { PALETTE } from './theme';
import { DEFAULT_LOOK, type Look, type Point } from '../core';
import { HAIR_COLOURS } from '../content/skins';
import { HATS } from './lookArt/hats';
import { HAIRDOS } from './lookArt/hair';
import type { HandAt } from './lookArt/hand';
import { oval, outlined, paintShape, pill, reach, roundEnds, shape } from './lookArt/paint';
import { bareEnd, relaxedArm, TOPS, type Top } from './lookArt/tops';
import {
  DRAW_ORDER,
  HEAD_UNIT,
  farArmMirrored,
  HELMET_TOP,
  PART_BOUNDS,
  RAISED_ARM_ANGLE,
  STANDING_UNIT,
  type Bounds,
  type Circle,
  type PartName,
  type Parts,
} from './utils/riderPose';

/** A box in art units; the pivot is (0, pivotY) and `unit` is the art unit in rider radii. */
export interface Art {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly unit: number;
  readonly pivotY: number;
  readonly paint: Paint;
}

/** `legSingle` is one of the two legs, for when they come apart before a landing. */
export type ArtName = PartName | 'legSingle' | 'headSurprised' | 'standing';
/** `hair` is the loose hair behind the body, on the head's pose; only some hairdos have it, and then the heads leave it out. */
export type RiderArt = Readonly<Record<ArtName, Art>> & { readonly hair?: Art };

const FEET_Y = 352;
// room around the painted part, because baking clears the outer rows of a texture
const PART_MARGIN = 4;

const face = (ctx: CanvasRenderingContext2D, surprised: boolean): void => {
  const eyeHeight = surprised ? 23 : 18;
  oval(ctx, 0, 0, 100, 100, outlined(PALETTE.head));
  oval(ctx, 14, 26, 13, eyeHeight, { fill: PALETTE.ink });
  oval(ctx, 66, 26, 12, eyeHeight, { fill: PALETTE.ink });
  oval(ctx, 18, 19, 5, 5, { fill: PALETTE.surface });
  oval(ctx, 70, 19, 5, 5, { fill: PALETTE.surface });
  if (surprised) {
    oval(ctx, 42, 68, 15, 19, { fill: PALETTE.ink });
  } else {
    shape(ctx, 'M4 56 Q42 62 78 54 Q72 90 40 90 Q10 88 4 56 Z', outlined(PALETTE.ink, 6));
    shape(ctx, 'M22 80 Q40 68 60 79 Q50 88 40 87 Q28 87 22 80 Z', { fill: PALETTE.tongue });
  }
  ctx.globalAlpha = 0.7;
  oval(ctx, -22, 52, 12, 12, { fill: PALETTE.cheek });
  ctx.globalAlpha = 1;
};

const shoe = (ctx: CanvasRenderingContext2D, x: number, sole: number): void => {
  shape(ctx, `M${String(x - 32)} ${String(sole)} q0 -30 32 -30 h10 q32 4 32 30 Z`, outlined(PALETTE.surface, 10));
};

const legs = (ctx: CanvasRenderingContext2D): void => {
  for (const side of [-1, 1]) {
    const x = 32 * side;
    ctx.lineCap = 'butt';
    shape(ctx, `M${String(x)} 246 V328`, { stroke: PALETTE.ink, width: 66 });
    shape(ctx, `M${String(x)} 240 V326`, { stroke: PALETTE.legs, width: 42 });
    roundEnds(ctx);
    shoe(ctx, x, FEET_Y);
  }
};

const sideLeg = (ctx: CanvasRenderingContext2D, x: number, y: number): void => {
  const top = `M${String(x)} ${String(y - 62)}`;
  ctx.lineCap = 'butt';
  shape(ctx, `${top} V${String(y + 66)}`, { stroke: PALETTE.ink, width: 66 });
  roundEnds(ctx);
  shape(ctx, `${top} V${String(y - 61)}`, { stroke: PALETTE.ink, width: 66 });
  shape(ctx, `${top} V${String(y + 64)}`, { stroke: PALETTE.legs, width: 42 });
  shoe(ctx, x, y + 89);
};

// the far leg is painted first and peeks out above and ahead, never towards the ground side
const sideLegs = (ctx: CanvasRenderingContext2D): void => {
  sideLeg(ctx, 20, -13);
  sideLeg(ctx, 0, 0);
};

// the hanging arm of the ride, turned as a whole with its part; the thumb is at the front, or on top of a reaching arm
const SIDE_HAND: HandAt = { x: 0, y: 56, turn: 0, thumb: 1 };

const sideArm = (ctx: CanvasRenderingContext2D, { short, sleeve }: Top): void => {
  roundEnds(ctx);
  shape(ctx, short === true ? 'M0 -48 V-20' : 'M0 -48 V34', { stroke: PALETTE.ink, width: 58 });
  bareEnd(ctx, short === true ? 'M0 -16 V48' : undefined, SIDE_HAND);
  shape(ctx, short === true ? 'M0 -48 V-20' : 'M0 -48 V24', { stroke: sleeve, width: 37 });
};

const sideTorso = (ctx: CanvasRenderingContext2D, { body, side }: Top): void => {
  roundEnds(ctx);
  const outline = pill(-58, -94, 116, 188);
  paintShape(ctx, outline, { fill: body });
  ctx.save();
  ctx.clip(outline);
  side(ctx);
  ctx.restore();
  paintShape(ctx, outline, { stroke: PALETTE.ink, width: 13 });
};

const raisedArm = (ctx: CanvasRenderingContext2D, side: number, { short, sleeve }: Top): void => {
  const at = (x: number): string => String(x * side);
  const whole = `M${at(56)} 122 Q${at(120)} 108 ${at(134)} 34`;
  // the two halves of `whole`, split where a short sleeve ends
  const upper = `M${at(56)} 122 Q${at(88)} 115 ${at(107.5)} 93`;
  const limb = short === true ? upper : whole;
  shape(ctx, limb, { stroke: PALETTE.ink, width: 58 });
  const forearm = `M${at(107.5)} 93 Q${at(127)} 71 ${at(134)} 34`;
  // turned as the side arm ends a landing and not along the sleeve, so that the hand does not snap; thumbs inward
  const thumb = side < 0 ? -1 : 1;
  bareEnd(ctx, short === true ? forearm : undefined, {
    x: 137 * side,
    y: 12,
    turn: -thumb * RAISED_ARM_ANGLE,
    thumb,
  });
  shape(ctx, limb, { stroke: sleeve, width: 37 });
};

const partArt = ({ left, top, right, bottom }: Bounds, paint: Paint): Art => ({
  left: left - PART_MARGIN,
  top: top - PART_MARGIN,
  width: right - left + PART_MARGIN * 2,
  height: bottom - top + PART_MARGIN * 2,
  unit: STANDING_UNIT,
  pivotY: 0,
  paint,
});

// with its ink edge
const FACE_RADIUS = 107;
const FACE_BOX = { left: -130, top: -120, right: 130, bottom: 120 };
const STANDING_BOX = { left: -175, top: -135, right: 175, bottom: FEET_Y + 18 };

const boxOf = ({ left, top, right, bottom }: typeof FACE_BOX): Pick<Art, 'left' | 'top' | 'width' | 'height'> => ({
  left,
  top,
  width: right - left,
  height: bottom - top,
});

const pick = <T>(table: Readonly<Record<string, T>>, id: string, fallback: string): T =>
  table[id] ?? (table[fallback] as T);

const hairColour = (id: string): number => HAIR_COLOURS.find((c) => c.id === id)?.hex ?? PALETTE.hair;

const BODY = 'M-52 96 H52 Q76 100 74 140 L68 246 H-68 L-74 140 Q-76 100 -52 96 Z';

interface Dressed {
  readonly hat: (typeof HATS)[string];
  readonly hairdo: (typeof HAIRDOS)[string];
  readonly shirt: (typeof TOPS)[string];
  readonly crown: (ctx: CanvasRenderingContext2D) => void;
  readonly hairBehind: (ctx: CanvasRenderingContext2D) => void;
  readonly faceUnder: (ctx: CanvasRenderingContext2D, surprised: boolean) => void;
}

const dressed = ({ head, top, hair, hairColor }: Look): Dressed => {
  const hat = pick(HATS, head, DEFAULT_LOOK.head);
  const hairdo = pick(HAIRDOS, hair, DEFAULT_LOOK.hair);
  const shirt = pick(TOPS, top, DEFAULT_LOOK.top);
  const colour = hairColour(hairColor);
  const crown = (ctx: CanvasRenderingContext2D): void => {
    (hat.open === true ? hairdo.top : hairdo.fringe)?.(ctx, colour);
    hat.paint(ctx);
  };
  const underBrim = (ctx: CanvasRenderingContext2D, paint: () => void): void => {
    if (hat.brim === undefined) {
      paint();
      return;
    }
    ctx.save();
    ctx.clip(new Path2D(`M-250 ${String(hat.brim)} H250 V400 H-250 Z`));
    paint();
    ctx.restore();
  };
  const hairBehind = (ctx: CanvasRenderingContext2D): void => {
    underBrim(ctx, () => (hat.open === true ? hairdo.back : (hairdo.tucked ?? hairdo.back))?.(ctx, colour));
  };
  const faceUnder = (ctx: CanvasRenderingContext2D, surprised: boolean): void => {
    underBrim(ctx, () => {
      face(ctx, surprised);
    });
  };
  return { hat, hairdo, shirt, crown, hairBehind, faceUnder };
};

const riderArtFor = (look: Look): RiderArt => {
  const { hat, hairdo, shirt, crown, hairBehind, faceUnder } = dressed(look);
  const headArt = (surprised: boolean): Art => ({
    ...boxOf(reach(FACE_BOX, hat.extent, hairdo.extent)),
    unit: HEAD_UNIT,
    pivotY: 0,
    paint: (ctx): void => {
      roundEnds(ctx);
      if (hairdo.loose !== true) hairBehind(ctx);
      faceUnder(ctx, surprised);
      crown(ctx);
    },
  });
  const hair: Art = {
    ...headArt(false),
    paint: (ctx): void => {
      roundEnds(ctx);
      hairBehind(ctx);
    },
  };
  const standing: Art = {
    ...boxOf(reach(STANDING_BOX, hat.extent, hairdo.extent)),
    unit: STANDING_UNIT,
    pivotY: FEET_Y,
    paint: (ctx): void => {
      roundEnds(ctx);
      hairBehind(ctx);
      legs(ctx);
      raisedArm(ctx, -1, shirt);
      raisedArm(ctx, 1, shirt);
      shape(ctx, BODY, outlined(shirt.body));
      shirt.pattern(ctx);
      faceUnder(ctx, false);
      crown(ctx);
    },
  };
  const arm = partArt(PART_BOUNDS.arm, (ctx) => {
    sideArm(ctx, shirt);
  });
  return {
    arm2: arm,
    leg: partArt(PART_BOUNDS.leg, (ctx) => {
      roundEnds(ctx);
      sideLegs(ctx);
    }),
    legSingle: partArt(PART_BOUNDS.leg, (ctx) => {
      roundEnds(ctx);
      sideLeg(ctx, 0, 0);
    }),
    torso: partArt(PART_BOUNDS.torso, (ctx) => {
      sideTorso(ctx, shirt);
    }),
    arm,
    head: headArt(false),
    headSurprised: headArt(true),
    standing,
    ...(hairdo.loose === true && { hair }),
  };
};

export interface LookPictures {
  /** The whole head with all of its hair, for the cards. */
  readonly head: Art;
  /** The whole rider with arms hanging, for the Look screen. */
  readonly relaxed: Art;
  /** Only the top: body, arms and pattern. */
  readonly top: Art;
}

// the arms hang within the body's width, so the box is narrower than the one for raised arms
const RELAXED_BOX = { left: -140, top: -135, right: 140, bottom: FEET_Y + 18 };
const TOP_BOX = { left: -150, top: 70, right: 150, bottom: 262 };

const lookPicturesFor = (look: Look): LookPictures => {
  const { hat, hairdo, shirt, crown, hairBehind, faceUnder } = dressed(look);
  const wear = (ctx: CanvasRenderingContext2D): void => {
    roundEnds(ctx);
    relaxedArm(ctx, -1, shirt);
    relaxedArm(ctx, 1, shirt);
    shape(ctx, BODY, outlined(shirt.body));
    shirt.pattern(ctx);
  };
  const { standing, head } = riderArt(look);
  return {
    head: {
      ...head,
      paint: (ctx): void => {
        roundEnds(ctx);
        hairBehind(ctx);
        faceUnder(ctx, false);
        crown(ctx);
      },
    },
    relaxed: {
      ...standing,
      ...boxOf(reach(RELAXED_BOX, hat.extent, hairdo.extent)),
      paint: (ctx): void => {
        roundEnds(ctx);
        hairBehind(ctx);
        legs(ctx);
        wear(ctx);
        faceUnder(ctx, false);
        crown(ctx);
      },
    },
    top: { ...boxOf(TOP_BOX), unit: STANDING_UNIT, pivotY: 0, paint: wear },
  };
};

/** How far the hat reaches above the head's centre, in rider radii; never less than a helmet. */
export const deckHeadTop = (look: Look): number =>
  Math.max(HELMET_TOP, -(pick(HATS, look.head, DEFAULT_LOOK.head).extent?.top ?? 0) * HEAD_UNIT);

/** Circles around the face and the hat, in head art units, for resting them on the ground; hair may overlap it. */
export const headOutline = (look: Look): readonly Circle[] => {
  return [[0, 0, FACE_RADIUS], ...(pick(HATS, look.head, DEFAULT_LOOK.head).outline ?? [])];
};

export const lookKey = (look: Look): string => [look.head, look.top, look.hair, look.hairColor].join('|');

// the drawings are closures, not canvases, but every look the Look screen paints would stay for good without a limit
const CACHED_LOOKS = 48;

const remember = <T>(cache: Map<string, T>, key: string, value: T): void => {
  if (cache.size >= CACHED_LOOKS) {
    const oldest = [...cache.keys()].find((k) => k !== lookKey(DEFAULT_LOOK));
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
};

const cache = new Map<string, RiderArt>();

/** The drawings of one look; built once per look, so changing the look is the only time they are made. */
export const riderArt = (look: Look): RiderArt => {
  const key = lookKey(look);
  const known = cache.get(key);
  if (known) return known;
  const made = riderArtFor(look);
  remember(cache, key, made);
  return made;
};

const pictures = new Map<string, LookPictures>();

export const lookPictures = (look: Look): LookPictures => {
  const key = lookKey(look);
  const known = pictures.get(key);
  if (known) return known;
  const made = lookPicturesFor(look);
  remember(pictures, key, made);
  return made;
};

export const RIDER_ART: RiderArt = riderArt(DEFAULT_LOOK);

/** Paints a seated or ragdoll figure in place, each part turned about its pivot; `radius` is the rider's size in dp. */
export const paintFigure = (
  ctx: CanvasRenderingContext2D,
  parts: Parts,
  toScreen: (p: Point) => Point,
  radius: number,
  arts: RiderArt = RIDER_ART,
): void => {
  const layers = DRAW_ORDER.map((name) => [arts[name], parts[name]] as const);
  for (const [art, pose] of arts.hair ? [[arts.hair, parts.head] as const, ...layers] : layers) {
    const at = toScreen(pose);
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(-pose.angle);
    const mirrored = pose === parts.arm2 && farArmMirrored(parts);
    ctx.scale(art.unit * radius * (mirrored ? -1 : 1), art.unit * radius);
    ctx.translate(0, -art.pivotY);
    art.paint(ctx);
    ctx.restore();
  }
};
