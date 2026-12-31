import type * as Phaser from 'phaser';
import {
  dismountBonus,
  impactOf,
  needsRagdoll,
  ragdollTimeAt,
  RIDER_HEIGHT,
  type Impact,
  type Point,
  type Ragdoll,
  type RideResult,
} from '../core';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { STRINGS } from './strings';
import { CONFETTI_COLOURS, css, FONT_FAMILY, PALETTE } from './theme';
import { ratioOf } from './utils/density';
import {
  besideFace,
  clampCentre,
  cueSide,
  CUE_GLIDE_S,
  PEAK_POP,
  type CueSide,
  BURST,
  CONFETTI_COUNT,
  confettiAt,
  cueAt,
  CUE_MIN_SHARE,
  FALL_CUE,
  HOP_CUE,
  hopCueBonus,
  hopCueGold,
  hopCueSize,
  hopPath,
  IMPACT_CUE,
  LANDED_CUE,
  PUFF_CIRCLES,
  PUFF_LIFE,
  puffAt,
  sampleAt,
  SPEED_LINE,
  SPEED_LINE_COUNT,
  streakAt,
  tiltedFit,
  trailDots,
  type Bounds,
  type CueFrame,
  type Disc,
  type HopPath,
  type Piece,
  type Streak,
} from './utils/rideEffects';
import { impactLife } from './utils/replay';
import type { ViewTransform } from './utils/view';

// above the rider, below the HUD at 0 and the result card at 0.7, so the card covers the effects
const DEPTH = { sprites: -1, cues: 0.3 } as const;
const DISC_DP = 28;
const TRAIL_DOT_DP = 5;
const PIECE_DP = { width: 10, height: 7 } as const;
const CUE_GAP_PX = 8;
const STROKE_SHARE = 0.24;
const CUE_TILT_DEG = -5;
const PUFF_SLOTS = 3;
const TRAIL_SLOTS = 48;
// one switch for the speed streaks, the first thing to drop if the ride stops fitting the frame budget
const SPEED_LINES_ENABLED = true as boolean;
const STREAK_BASE_DP = 32;
const STREAK_ALPHA = 0.9;

const ORIGIN: Point = { x: 0, y: 0 };

export interface EffectsFrame {
  readonly ride: RideResult;
  /** Seconds since the start of the ride; keeps running after the ride ends so a finish can play out. */
  readonly clock: number;
  /** Undefined until the ragdoll worker has answered, and for rides that never fall. */
  readonly crash: Ragdoll | undefined;
  readonly view: ViewTransform;
  /** Screen area, in dp, the cues must stay inside. */
  readonly bounds: Bounds;
  /** Screen box of the rider's head, which no word may hide. */
  readonly face?: Bounds | undefined;
  readonly reducedMotion: boolean;
}

class Pool {
  private shown = 0;

  constructor(readonly images: readonly Phaser.GameObjects.Image[]) {}

  show(count: number): void {
    const n = Math.min(count, this.images.length);
    for (let i = n; i < this.shown; i++) this.images[i]?.setVisible(false);
    for (let i = this.shown; i < n; i++) this.images[i]?.setVisible(true);
    this.shown = n;
  }
}

interface Drawn {
  readonly x: number;
  readonly y: number;
  /** The share of its size the word is drawn at. */
  readonly share: number;
}

interface Place {
  readonly side: CueSide;
  readonly born: number;
  readonly bounds: Bounds;
  /** The share of its size the word may still have: it only shrinks, or a tumbling rider would make it breathe. */
  cap: number;
  /** Where the word was, at which age, if it left there for the side of the head. */
  readonly from?: Drawn & { readonly age: number };
}

interface CueSprite {
  readonly image: Phaser.GameObjects.Image;
  key: string;
  visible: boolean;
  /** Where a word stands; once beside the head it does not change sides while it is up. */
  place: Place | undefined;
  /** As last drawn. */
  drawn: Drawn;
}

interface Baked {
  readonly width: number;
  readonly height: number;
}

type Tone = 'white' | 'gold' | 'burst';

interface EndCue {
  readonly key: string;
  readonly life: number;
}

interface Parts {
  readonly ratio: number;
  readonly dust: Pool;
  readonly trail: Pool;
  readonly confetti: Pool;
  readonly hopCue: CueSprite;
  readonly endCue: CueSprite;
  readonly impactCue: CueSprite;
  readonly streaks: Pool;
}

const paintDisc = (ctx: CanvasRenderingContext2D): void => {
  ctx.fillStyle = css(PALETTE.surface);
  ctx.beginPath();
  ctx.arc(DISC_DP / 2, DISC_DP / 2, DISC_DP / 2 - 0.5, 0, Math.PI * 2);
  ctx.fill();
};

const paintPiece = (ctx: CanvasRenderingContext2D): void => {
  ctx.fillStyle = css(PALETTE.surface);
  ctx.beginPath();
  ctx.roundRect(0, 0, PIECE_DP.width, PIECE_DP.height, 1.5);
  ctx.fill();
};

const paintStreak = (ctx: CanvasRenderingContext2D): void => {
  ctx.globalAlpha = STREAK_ALPHA;
  ctx.fillStyle = css(PALETTE.surface);
  ctx.beginPath();
  ctx.roundRect(0, 0, STREAK_BASE_DP, SPEED_LINE.width, SPEED_LINE.width / 2);
  ctx.fill();
};

const fontOf = (size: number): string => `bold ${String(size)}px ${FONT_FAMILY}`;

const cueKey = (text: string, size: number, tone: Tone): string => `${text}|${String(size)}|${tone}`;

const toneOf = (gold: boolean): Tone => (gold ? 'gold' : 'white');

// the word that closes the ride: standing on the feet, or the fall that follows a too fast finish or a flight off the track
const endWord = (ride: RideResult): { text: string; size: number; tone: Tone; life: number } | undefined => {
  if (ride.dismount?.result === 'landed') {
    const bonus = dismountBonus(ride);
    return bonus > 0
      ? { text: STRINGS.dismountCue(bonus), size: LANDED_CUE.size, tone: 'gold', life: LANDED_CUE.life }
      : undefined;
  }
  if (!needsRagdoll(ride)) return undefined;
  return ride.dismount
    ? { text: STRINGS.finishCue, size: FALL_CUE.size, tone: 'gold', life: FALL_CUE.life }
    : { text: STRINGS.fellCue, size: FALL_CUE.size, tone: 'white', life: FALL_CUE.life };
};

const burstPoints = (size: number): Point[] =>
  Array.from({ length: BURST.points }, (_, i) => {
    const angle = (i * 2 * Math.PI) / BURST.points;
    const radius = size * BURST.reach * (i % 2 === 0 ? 1 : BURST.inner);
    return { x: Math.cos(angle) * radius * BURST.stretch, y: Math.sin(angle) * radius };
  });

/** Hop trail, landing dust, confetti and the floating cues; every sprite is pooled and drawn from baked textures. */
export class RideEffects {
  private parts: Parts | undefined;
  private paths: { readonly ride: RideResult; readonly byHop: (HopPath | undefined)[] } | undefined;
  private baked:
    | {
        readonly ride: RideResult;
        readonly keys: Map<string, Baked>;
        readonly end: EndCue | undefined;
        readonly impactKey: string | undefined;
      }
    | undefined;
  private impact: { readonly crash: Ragdoll; readonly at: Impact | undefined } | undefined;
  private readonly cue: CueFrame = { alpha: 1, rise: 0, scale: 1 };
  private readonly disc: Disc = { x: 0, y: 0, radius: 0 };
  private readonly piece: Piece = { x: 0, y: 0, angle: 0 };
  private readonly streak: Streak = { x: 0, y: 0, length: 0, angle: 0 };
  private ox = 0;
  private oy = 0;
  private zoom = 1;

  constructor(private readonly scene: Phaser.Scene) {}

  warm(): void {
    this.prepare();
  }

  update(frame: EffectsFrame | undefined): void {
    if (!frame) {
      this.hide();
      return;
    }
    const parts = this.prepare();
    const { ride, crash, clock, view, reducedMotion } = frame;
    if (this.paths?.ride !== ride) this.paths = { ride, byHop: [] };
    if (this.baked?.ride !== ride) this.bake(ride);
    const origin = view.toScreen(ORIGIN);
    this.ox = origin.x;
    this.oy = origin.y;
    this.zoom = view.scale;

    let dots = 0;
    let puffs = 0;
    let cueHop = -1;
    let inAir = false;
    for (let index = 0; index < ride.hops.length; index++) {
      const hop = ride.hops[index];
      if (!hop) continue;
      const airborne = trailDots(hop, clock, TRAIL_SLOTS) > 0;
      inAir ||= airborne;
      const age = clock - hop.landingT;
      const dusting = age >= 0 && age <= PUFF_LIFE;
      if (airborne || dusting) {
        const path = this.pathOf(ride, index);
        if (airborne) {
          const count = trailDots(hop, clock, path.xs.length);
          for (let k = 0; k < count && dots < TRAIL_SLOTS; k++) {
            parts.trail.images[dots++]?.setPosition(this.sx(path.xs[k] ?? 0), this.sy(path.ys[k] ?? 0));
          }
        }
        if (dusting && puffs < PUFF_SLOTS) {
          this.puff(parts, puffs++, this.sx(path.landing.x), this.sy(path.landing.y), age);
        }
      }
      if (age >= 0 && age <= HOP_CUE.life && hopCueBonus(hop.airtime, index) !== undefined) cueHop = index;
    }
    parts.trail.show(dots);
    this.streaks(parts, ride, clock, inAir || reducedMotion);

    const landed = ride.dismount?.result === 'landed';
    const last = ride.samples.at(-1);
    const sinceEnd = clock - ride.time;
    if (landed && last) {
      if (sinceEnd >= 0 && sinceEnd <= PUFF_LIFE && puffs < PUFF_SLOTS) {
        this.puff(parts, puffs++, this.sx(last.x), this.sy(last.y), sinceEnd);
      }
      this.confetti(parts, sinceEnd, this.sx(last.x), this.sy(last.y), reducedMotion);
    } else parts.confetti.show(0);
    parts.dust.show(puffs * PUFF_CIRCLES);

    const { end, impactKey } = this.baked ?? {};
    const fallShown =
      end !== undefined && last !== undefined && needsRagdoll(ride) && sinceEnd >= 0 && sinceEnd <= end.life;
    const hop = ride.hops[cueHop];
    const bonus = hop ? hopCueBonus(hop.airtime, cueHop) : undefined;
    if (hop && bonus !== undefined && !fallShown) {
      const path = this.pathOf(ride, cueHop);
      this.placeCue(
        parts.hopCue,
        cueKey(STRINGS.hopCue(bonus), hopCueSize(bonus), toneOf(hopCueGold(bonus))),
        HOP_CUE.life,
        clock - hop.landingT,
        path.landing,
        hop.landingT,
        0,
        frame,
      );
    } else this.hideCue(parts.hopCue);
    if (end && last) {
      const taken = parts.impactCue.place?.side ?? 0;
      this.placeCue(parts.endCue, end.key, end.life, sinceEnd, last, ride.time, taken, frame);
    } else this.hideCue(parts.endCue);
    const impact = crash && impactKey ? this.impactAt(crash) : undefined;
    const fallen = crash ? ragdollTimeAt(crash, sinceEnd) : undefined;
    if (crash && impact && impactKey && fallen !== undefined) {
      const life = impactLife(crash, sinceEnd);
      const taken = parts.endCue.place?.side ?? 0;
      this.placeCue(parts.impactCue, impactKey, life, fallen - impact.t, impact, impact.t, taken, frame);
    } else this.hideCue(parts.impactCue);
  }

  destroy(): void {
    this.dropCues();
    const { parts } = this;
    if (!parts) return;
    for (const pool of [parts.dust, parts.trail, parts.confetti, parts.streaks])
      for (const image of pool.images) image.destroy();
    for (const cue of [parts.hopCue, parts.endCue, parts.impactCue]) cue.image.destroy();
    this.scene.textures.remove(this.key('disc'));
    this.scene.textures.remove(this.key('piece'));
    this.scene.textures.remove(this.key('streak'));
    this.parts = undefined;
    this.paths = undefined;
    this.impact = undefined;
  }

  private impactAt(crash: Ragdoll): Impact | undefined {
    if (this.impact?.crash !== crash) this.impact = { crash, at: impactOf(crash) };
    return this.impact.at;
  }

  private pathOf(ride: RideResult, index: number): HopPath {
    const cache = this.paths?.byHop;
    const hop = ride.hops[index];
    const cached = cache?.[index];
    if (cached) return cached;
    if (!cache || !hop) throw new Error(`no hop ${String(index)}`);
    const path = hopPath(ride, hop);
    cache[index] = path;
    return path;
  }

  private sx(worldX: number): number {
    return this.ox + worldX * this.zoom;
  }

  private sy(worldY: number): number {
    return this.oy - worldY * this.zoom;
  }

  private puff(parts: Parts, slot: number, x: number, y: number, age: number): void {
    const { disc } = this;
    for (let i = 0; i < PUFF_CIRCLES; i++) {
      puffAt(i, age, disc);
      parts.dust.images[slot * PUFF_CIRCLES + i]
        ?.setPosition(x + disc.x, y + disc.y)
        .setScale((disc.radius * 2) / (DISC_DP * parts.ratio));
    }
  }

  private streaks(parts: Parts, ride: RideResult, clock: number, suppressed: boolean): void {
    const riding = !suppressed && clock >= 0 && clock < ride.time;
    const sample = SPEED_LINES_ENABLED && riding ? sampleAt(ride.samples, clock) : undefined;
    if (!sample) {
      parts.streaks.show(0);
      return;
    }
    const { streak } = this;
    const x = this.sx(sample.x);
    const y = this.sy(sample.y);
    let count = 0;
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      if (!streakAt(i, clock, sample.speed, sample.heading, streak)) break;
      parts.streaks.images[i]
        ?.setPosition(x + streak.x, y + streak.y)
        .setRotation(streak.angle)
        .setScale(streak.length / (STREAK_BASE_DP * parts.ratio), 1 / parts.ratio);
      count++;
    }
    parts.streaks.show(count);
  }

  private confetti(parts: Parts, u: number, x: number, y: number, reducedMotion: boolean): void {
    if (reducedMotion || u < 0) {
      parts.confetti.show(0);
      return;
    }
    const { piece } = this;
    let count = 0;
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      if (!confettiAt(i, u, piece)) break;
      parts.confetti.images[i]?.setPosition(x + piece.x, y + piece.y).setRotation(piece.angle);
      count++;
    }
    parts.confetti.show(count);
  }

  private placeCue(
    cue: CueSprite,
    key: string,
    life: number,
    age: number,
    at: Point,
    born: number,
    taken: CueSide,
    frame: EffectsFrame,
  ): void {
    const frameOf = this.cue;
    const size = this.baked?.keys.get(key);
    if (!size || !cueAt(age, life, frame.reducedMotion, frameOf)) {
      this.hideCue(cue);
      return;
    }
    const ratio = ratioOf(this.scene.scale);
    const { bounds, face } = frame;
    const headTop = this.sy(at.y) - RIDER_HEIGHT * this.zoom - CUE_GAP_PX;
    const width0 = size.width / ratio;
    const height0 = size.height / ratio;
    const sideFor = (scale: number, estimate: number): CueSide =>
      face ? cueSide(width0 * scale, height0 * scale, CUE_TILT_DEG, this.sx(at.x), estimate, face, bounds, taken) : 0;
    const roomOn = (side: -1 | 1, head: Bounds): number =>
      tiltedFit(width0, height0, CUE_TILT_DEG, besideFace(side, head, bounds)).share;
    if (cue.place?.born !== born || cue.place.bounds !== bounds) {
      cue.place = { side: sideFor(frame.reducedMotion ? 1 : PEAK_POP, headTop), born, bounds, cap: 1 };
    } else {
      const was = cue.place.side;
      // the top now holds the word down onto the head (lower down, a head rising into a word leaves it be), or the
      // head, moved or replayed, has left too little room beside it
      const lost =
        was === 0
          ? headTop - height0 * frameOf.scale - frameOf.rise < bounds.top
          : !face || roomOn(was, face) < CUE_MIN_SHARE;
      const side = lost ? sideFor(Math.max(1, frameOf.scale), Number.POSITIVE_INFINITY) : was;
      if (side !== was)
        cue.place = { side, born, bounds, cap: 1, ...(!frame.reducedMotion && { from: { ...cue.drawn, age } }) };
    }
    const { side, from } = cue.place;
    const beside = side !== 0 && face ? face : undefined;
    const area = beside && side !== 0 ? besideFace(side, beside, bounds) : bounds;
    // measured at rest, so that the pop does not count against the word
    cue.place.cap = Math.min(cue.place.cap, tiltedFit(width0, height0, CUE_TILT_DEG, area).share);
    const popped = tiltedFit(width0 * frameOf.scale, height0 * frameOf.scale, CUE_TILT_DEG, area).share;
    const share = Math.min(cue.place.cap, popped);
    const { width, height } = tiltedFit(
      width0 * frameOf.scale * share,
      height0 * frameOf.scale * share,
      CUE_TILT_DEG,
      area,
    );
    const wanted = beside ? (side < 0 ? area.right - width / 2 : area.left + width / 2) : this.sx(at.x);
    const level = beside ? (beside.top + beside.bottom) / 2 : headTop - height / 2;
    const end = {
      x: clampCentre(wanted, width, area.left, area.right),
      y: clampCentre(level - frameOf.rise, height, bounds.top, bounds.bottom),
      share,
    };
    // an age before the start of the glide is the same word replayed, which is where it glided to
    const gone = from && age >= from.age ? Math.min(1, (age - from.age) / CUE_GLIDE_S) : 1;
    const between = (a: number, b: number): number => a + (b - a) * gone;
    cue.drawn = from
      ? this.inside(
          { x: between(from.x, end.x), y: between(from.y, end.y), share: between(from.share, end.share) },
          width0 * frameOf.scale,
          height0 * frameOf.scale,
          bounds,
        )
      : end;
    if (cue.key !== key) {
      cue.key = key;
      cue.image.setTexture(this.textureKey(key));
    }
    if (!cue.visible) {
      cue.visible = true;
      cue.image.setVisible(true);
    }
    cue.image
      .setPosition(cue.drawn.x, cue.drawn.y)
      .setScale((frameOf.scale * cue.drawn.share) / ratio)
      .setAlpha(frameOf.alpha);
  }

  // halfway through a glide the pop may have grown the word past what its place there has room for
  private inside({ x, y, share }: Drawn, width: number, height: number, area: Bounds): Drawn {
    const fit = tiltedFit(width * share, height * share, CUE_TILT_DEG, area);
    return {
      x: clampCentre(x, fit.width, area.left, area.right),
      y: clampCentre(y, fit.height, area.top, area.bottom),
      share: share * fit.share,
    };
  }

  private hideCue(cue: CueSprite): void {
    if (!cue.visible) return;
    cue.visible = false;
    cue.place = undefined;
    cue.image.setVisible(false);
  }

  private hide(): void {
    const { parts } = this;
    if (!parts) return;
    for (const pool of [parts.dust, parts.trail, parts.confetti, parts.streaks]) pool.show(0);
    for (const cue of [parts.hopCue, parts.endCue, parts.impactCue]) this.hideCue(cue);
  }

  private textureKey(key: string): string {
    return this.key(`cue:${key}`);
  }

  private dropCues(): void {
    const { parts } = this;
    if (parts) {
      for (const cue of [parts.hopCue, parts.endCue, parts.impactCue]) {
        cue.key = '';
        cue.place = undefined;
      }
    }
    for (const key of this.baked?.keys.keys() ?? []) this.scene.textures.remove(this.textureKey(key));
    this.baked = undefined;
  }

  // every string a ride can show is known up front, so the outlined words are painted once, when the ride starts
  private bake(ride: RideResult): void {
    this.dropCues();
    const keys = new Map<string, Baked>();
    const ratio = ratioOf(this.scene.scale);
    const words: { text: string; size: number; tone: Tone }[] = [];
    ride.hops.forEach((hop, index) => {
      const bonus = hopCueBonus(hop.airtime, index);
      if (bonus !== undefined)
        words.push({ text: STRINGS.hopCue(bonus), size: hopCueSize(bonus), tone: toneOf(hopCueGold(bonus)) });
    });
    const closing = endWord(ride);
    if (closing) words.push(closing);
    const impact = needsRagdoll(ride)
      ? { text: STRINGS.impactCue, size: IMPACT_CUE.size, tone: 'burst' as const }
      : undefined;
    if (impact) words.push(impact);
    this.baked = {
      ride,
      keys,
      end: closing && { key: cueKey(closing.text, closing.size, closing.tone), life: closing.life },
      impactKey: impact && cueKey(impact.text, impact.size, impact.tone),
    };
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) throw new Error('2d canvas is unavailable');
    for (const { text, size, tone } of words) {
      const key = cueKey(text, size, tone);
      if (keys.has(key)) continue;
      probe.font = fontOf(size);
      const burst = tone === 'burst';
      const stroke = burst ? BURST.line : size * STROKE_SHARE;
      const width = Math.ceil(
        burst ? size * BURST.reach * 2 * BURST.stretch + stroke * 2 : probe.measureText(text).width + stroke * 2,
      );
      const height = Math.ceil(burst ? size * BURST.reach * 2 + stroke * 2 : size * 1.4 + stroke * 2);
      keys.set(key, { width: width * ratio, height: height * ratio });
      addCanvasTexture(
        this.scene,
        this.textureKey(key),
        { width: Math.ceil(width * ratio), height: Math.ceil(height * ratio) },
        { x: ratio, y: ratio },
        (ctx) => {
          ctx.font = fontOf(size);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = stroke;
          ctx.strokeStyle = css(PALETTE.ink);
          if (burst) {
            ctx.beginPath();
            burstPoints(size).forEach(({ x, y }, i) => {
              if (i === 0) ctx.moveTo(width / 2 + x, height / 2 + y);
              else ctx.lineTo(width / 2 + x, height / 2 + y);
            });
            ctx.closePath();
            ctx.fillStyle = css(PALETTE.star);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = css(PALETTE.ink);
            ctx.fillText(text, width / 2, height / 2);
            return;
          }
          ctx.fillStyle = css(tone === 'gold' ? PALETTE.star : PALETTE.surface);
          ctx.strokeText(text, width / 2, height / 2);
          ctx.fillText(text, width / 2, height / 2);
        },
      );
    }
  }

  private key(name: string): string {
    return sceneKey(this.scene, `effects:${name}`);
  }

  private prepare(): Parts {
    const ratio = ratioOf(this.scene.scale);
    if (this.parts?.ratio === ratio) return this.parts;
    this.destroy();
    const side = Math.ceil(DISC_DP * ratio);
    addCanvasTexture(this.scene, this.key('disc'), { width: side, height: side }, { x: ratio, y: ratio }, paintDisc);
    addCanvasTexture(
      this.scene,
      this.key('piece'),
      { width: Math.ceil(PIECE_DP.width * ratio), height: Math.ceil(PIECE_DP.height * ratio) },
      { x: ratio, y: ratio },
      paintPiece,
    );
    addCanvasTexture(
      this.scene,
      this.key('streak'),
      { width: Math.ceil(STREAK_BASE_DP * ratio), height: Math.ceil(SPEED_LINE.width * ratio) },
      { x: ratio, y: ratio },
      paintStreak,
    );
    const { add } = this.scene;
    const pool = (count: number, texture: string, tints: (i: number) => number, scale: number): Pool =>
      new Pool(
        Array.from({ length: count }, (_, i) =>
          add
            .image(0, 0, this.key(texture))
            .setTint(tints(i))
            .setScale(scale)
            .setDepth(DEPTH.sprites)
            .setVisible(false),
        ),
      );
    const cue = (): CueSprite => ({
      image: add.image(0, 0, this.key('disc')).setAngle(CUE_TILT_DEG).setDepth(DEPTH.cues).setVisible(false),
      key: '',
      visible: false,
      place: undefined,
      drawn: { x: 0, y: 0, share: 1 },
    });
    this.parts = {
      ratio,
      dust: pool(PUFF_SLOTS * PUFF_CIRCLES, 'disc', () => PALETTE.surface, 1 / ratio),
      trail: pool(TRAIL_SLOTS, 'disc', () => PALETTE.surface, TRAIL_DOT_DP / (DISC_DP * ratio)),
      confetti: pool(
        CONFETTI_COUNT,
        'piece',
        (i) => CONFETTI_COLOURS[i % CONFETTI_COLOURS.length] ?? PALETTE.surface,
        1 / ratio,
      ),
      hopCue: cue(),
      endCue: cue(),
      impactCue: cue(),
      streaks: pool(SPEED_LINE_COUNT, 'streak', () => PALETTE.surface, 1 / ratio),
    };
    return this.parts;
  }
}
